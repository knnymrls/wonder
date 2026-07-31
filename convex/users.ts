import { v } from 'convex/values'
import {
  mutation,
  query,
  action,
  internalQuery,
  internalAction,
  internalMutation,
} from './_generated/server'
import type { MutationCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { api, internal } from './_generated/api'
import { getCurrentUser } from './model/users'
import { captureServer } from './model/analytics'
import { TRIAL_DAYS } from '../lib/entitlement'
import { nextDeliveryAtUtc } from '../lib/time'

const DAY_MS = 24 * 60 * 60 * 1000

const DEFAULT_PROFILE = {
  interests: [] as string[],
  avoidTopics: [] as string[],
  depthPreference: 'balanced' as const,
  curiosityMode: 'adjacent' as const,
  deliveryTime: '07:00',
  emailEnabled: true,
  smsEnabled: false,
}

/** Create the default learning profile if the user doesn't have one yet. The
 *  delivery cron's wake key (nextDeliveryAt) is seeded from the user's zone. */
async function ensureProfile(
  ctx: MutationCtx,
  userId: Id<'users'>,
  timezone?: string,
) {
  const profile = await ctx.db
    .query('learningProfiles')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique()
  if (!profile) {
    await ctx.db.insert('learningProfiles', {
      userId,
      ...DEFAULT_PROFILE,
      nextDeliveryAt: nextDeliveryAtUtc(timezone, DEFAULT_PROFILE.deliveryTime, Date.now()),
    })
  }
}

/** Case-insensitive, order-preserving union of interest strings. */
function mergeInterests(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((s) => s.toLowerCase()))
  const merged = [...existing]
  for (const raw of incoming) {
    const interest = raw.trim()
    if (!interest) continue
    const key = interest.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(interest)
  }
  return merged
}

/**
 * Claim the anonymous preview(s) for this device into the just-created account:
 * mark each unconverted `previewSessions` row converted, re-own its preview
 * article to the user (so it's their day-1 read), and seed the learning
 * profile's interests from the typed prompt + selected interests.
 *
 * Idempotent by construction — runs on every StoreUser mount (StrictMode
 * double-mount, retries). A session already `convertedUserId`-set is skipped, an
 * article already owned isn't re-patched, and interest merge de-dupes. Shares
 * `store`'s transaction, so the claim is atomic with user creation and the
 * concurrent double-mount is resolved by Convex's OCC retry (no partial-claim
 * state to heal). Seeds the profile only when there's something to seed, so it
 * never clobbers a non-empty profile (e.g. one onboarding already filled) with
 * an empty seed.
 */
async function claimPreviewSessions(
  ctx: MutationCtx,
  userId: Id<'users'>,
  anonymousId: string,
) {
  if (!anonymousId) return
  // Bounded: a device is rate-limited to a handful of previews/day, so this is
  // always small. The cap is a backstop so a long-lived id (the claim re-runs on
  // every StoreUser mount) can never read an unbounded set.
  const sessions = await ctx.db
    .query('previewSessions')
    .withIndex('by_anonymousId', (q) => q.eq('anonymousId', anonymousId))
    .take(50)

  const seed: string[] = []
  for (const session of sessions) {
    if (session.convertedUserId) continue // already claimed — idempotent skip
    await ctx.db.patch('previewSessions', session._id, { convertedUserId: userId })

    // Re-own the preview article (keep source:'preview') so /home shows it day-1.
    // Only adopt an unowned article; never steal one already owned by someone.
    // Seed from the article's clean model-extracted `topic` (good personalization
    // fuel) rather than the raw prompt, which can be a whole sentence; fall back
    // to the prompt when the article is gone or has no topic.
    let topicSeed = session.originalPrompt
    if (session.generatedArticleId) {
      const article = await ctx.db.get('articles', session.generatedArticleId)
      if (article) {
        if (article.topic) topicSeed = article.topic
        if (!article.userId) await ctx.db.patch('articles', article._id, { userId })
      }
    }

    // Seed from the topic + any interests selected on the landing page.
    seed.push(topicSeed, ...session.selectedInterests)
  }

  if (seed.length === 0) return // nothing to claim — leave the profile untouched

  const profile = await ctx.db
    .query('learningProfiles')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique()
  if (!profile) return // ensureProfile runs before this; defensive no-op
  const interests = mergeInterests(profile.interests, seed)
  if (interests.length !== profile.interests.length) {
    await ctx.db.patch('learningProfiles', profile._id, { interests })
  }
}

/**
 * Start the 7-day no-card trial if the user has no subscription yet. On first
 * creation, fire trial_started (scheduled — a mutation can't make the network
 * call itself) keyed to the Clerk id so it lands on the right PostHog person.
 */
async function ensureSubscription(
  ctx: MutationCtx,
  userId: Id<'users'>,
  clerkUserId?: string,
) {
  const sub = await ctx.db
    .query('subscriptions')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique()
  if (!sub) {
    await ctx.db.insert('subscriptions', {
      userId,
      status: 'trialing',
      trialEndsAt: Date.now() + TRIAL_DAYS * DAY_MS,
    })
    if (clerkUserId) {
      await ctx.scheduler.runAfter(0, internal.users.trackTrialStarted, {
        distinctId: clerkUserId,
      })
    }
  }
}

/** Capture trial_started out-of-band (scheduled from the store mutation). */
export const trackTrialStarted = internalAction({
  args: { distinctId: v.string() },
  handler: async (_ctx, args) => {
    await captureServer({ distinctId: args.distinctId, event: 'trial_started' })
  },
})

/** The acting user document, or null. */
export const current = query({
  args: {},
  handler: async (ctx) => getCurrentUser(ctx),
})

/**
 * The Clerk user id (the JWT `subject`) for a user, derived from the stored
 * `tokenIdentifier` (`<issuer>|<subject>`). Lets server-side actions without an
 * auth identity (e.g. the daily cron) attribute analytics to the SAME PostHog
 * person the browser identifies with `user.id`. Internal — never client-facing.
 */
export const clerkIdFor = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, args): Promise<string | null> => {
    const user = await ctx.db.get('users', args.userId)
    if (!user) return null
    return user.tokenIdentifier.split('|').pop() ?? null
  },
})

/**
 * Upsert the signed-in Clerk identity into `users` and ensure a default
 * learning profile exists. Identity (tokenIdentifier) is derived server-side
 * for authz; email/phone are profile data passed from the Clerk client because
 * the default Clerk→Convex JWT omits those claims. Token values win if present.
 */
export const store = mutation({
  args: {
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    // Stable per-device id (localStorage `wonder_anon_id`). Lets the Seam claim
    // the anonymous preview this device generated into the new account.
    anonymousId: v.optional(v.string()),
    // IANA zone from the browser (Intl…resolvedOptions().timeZone); drives the
    // timezone-aware daily delivery cron. Length-capped and never trusted blindly
    // — the cron resolves it through Intl and falls back to UTC on a bad value.
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) throw new Error('Not authenticated')

    const email = identity.email ?? args.email
    const phone = identity.phoneNumber ?? args.phone
    const timezone = args.timezone?.slice(0, 64)

    const existing = await ctx.db
      .query('users')
      .withIndex('by_tokenIdentifier', (q) =>
        q.eq('tokenIdentifier', identity.tokenIdentifier),
      )
      .unique()

    if (existing) {
      const patch: { email?: string; phone?: string; timezone?: string } = {}
      if (email && email !== existing.email) patch.email = email
      if (phone && phone !== existing.phone) patch.phone = phone
      if (timezone && timezone !== existing.timezone) patch.timezone = timezone
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch('users', existing._id, patch)
      }
      await ensureProfile(ctx, existing._id, timezone ?? existing.timezone)
      await ensureSubscription(ctx, existing._id, identity.subject)
      if (args.anonymousId) await claimPreviewSessions(ctx, existing._id, args.anonymousId)
      return existing._id
    }

    const userId = await ctx.db.insert('users', {
      tokenIdentifier: identity.tokenIdentifier,
      ...(email ? { email } : {}),
      ...(phone ? { phone } : {}),
      ...(timezone ? { timezone } : {}),
    })
    await ensureProfile(ctx, userId, timezone)
    await ensureSubscription(ctx, userId, identity.subject)
    if (args.anonymousId) await claimPreviewSessions(ctx, userId, args.anonymousId)
    return userId
  },
})

// Delete at most this many rows per purge pass. Bounds the transaction so a power
// user with a long article history (each carries an embedding vector) can't blow
// the per-mutation budget — `deleteAccount` loops until it reports done.
const PURGE_BATCH = 50

/**
 * Delete one bounded batch of a user's data, returning `done: true` only once
 * every owned row — and finally the user doc itself — is gone. Internal: the
 * public entry point is the `deleteAccount` action, which also stops billing.
 */
export const purgeUserData = internalMutation({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }): Promise<{ done: boolean }> => {
    let removed = 0

    // Heaviest table first (articles carry embedding vectors). Each of these is
    // capped and short-circuits, so a big history drains over multiple passes.
    const articles = await ctx.db
      .query('articles')
      .withIndex('by_userId_and_createdAt', (q) => q.eq('userId', userId))
      .take(PURGE_BATCH)
    for (const a of articles) await ctx.db.delete(a._id)
    removed += articles.length
    if (removed >= PURGE_BATCH) return { done: false }

    const feedback = await ctx.db
      .query('feedback')
      .withIndex('by_userId_and_articleId', (q) => q.eq('userId', userId))
      .take(PURGE_BATCH - removed)
    for (const f of feedback) await ctx.db.delete(f._id)
    removed += feedback.length
    if (removed >= PURGE_BATCH) return { done: false }

    const deliveries = await ctx.db
      .query('deliveries')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .take(PURGE_BATCH - removed)
    for (const d of deliveries) await ctx.db.delete(d._id)
    removed += deliveries.length
    if (removed >= PURGE_BATCH) return { done: false }

    const dailyRuns = await ctx.db
      .query('dailyRuns')
      .withIndex('by_userId_and_dateKey', (q) => q.eq('userId', userId))
      .take(PURGE_BATCH - removed)
    for (const r of dailyRuns) await ctx.db.delete(r._id)
    removed += dailyRuns.length
    if (removed >= PURGE_BATCH) return { done: false }

    // Singletons / tiny sets — only reached once the bounded tables above are
    // drained, so finishing them here (and the user doc) completes the delete.
    for (const p of await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .collect())
      await ctx.db.delete(p._id)

    for (const s of await ctx.db
      .query('pushSubscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .collect())
      await ctx.db.delete(s._id)

    for (const s of await ctx.db
      .query('subscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .collect())
      await ctx.db.delete(s._id)

    // Pre-signup previews this account claimed — drop the link rows too.
    for (const pv of await ctx.db
      .query('previewSessions')
      .withIndex('by_convertedUserId', (q) => q.eq('convertedUserId', userId))
      .collect())
      await ctx.db.delete(pv._id)

    await ctx.db.delete(userId)
    return { done: true }
  },
})

/**
 * Self-service account deletion (GDPR/CCPA). Cancels any Stripe subscription so
 * billing can't outlive the account, then purges all Convex data in bounded
 * batches. Deleting the Clerk identity is the client's final step (it owns the
 * session); this clears everything we store. Authenticated — only ever deletes
 * the calling user's own data.
 */
export const deleteAccount = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const user = await ctx.runQuery(api.users.current)
    if (!user) throw new Error('Not authenticated')

    // Stop billing first — a purge must never leave a live subscription behind.
    await ctx.runAction(internal.stripe.cancelSubscriptionForUser, { userId: user._id })

    // Loop the bounded purge until everything (incl. the user doc) is gone. The
    // cap is a runaway guard: PURGE_BATCH × 4000 is far beyond any real history.
    for (let i = 0; i < 4000; i++) {
      const { done } = await ctx.runMutation(internal.users.purgeUserData, {
        userId: user._id,
      })
      if (done) return
    }
    throw new Error('Account deletion did not complete — please contact support')
  },
})
