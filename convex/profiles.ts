import { v } from 'convex/values'
import { query, mutation } from './_generated/server'
import { curiosityMode, depthPreference } from './validators'
import { getCurrentUser, requireCurrentUser } from './model/users'
import { nextDeliveryAtUtc } from '../lib/time'

/** The acting user's learning profile, or null if unauthenticated / unset. */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx)
    if (!user) return null
    return await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .unique()
  },
})

/**
 * Which optional delivery channels are actually provisioned on this deployment.
 * SMS stays dormant until Twilio creds are set (see delivery.ts:sendArticleSms),
 * so the profile UI hides the SMS toggle until it can really deliver — no control
 * that silently no-ops. Mirrors how the push toggle gates on the VAPID key.
 */
export const channels = query({
  args: {},
  handler: async () => ({
    sms: Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM,
    ),
  }),
})

export const update = mutation({
  args: {
    interests: v.optional(v.array(v.string())),
    avoidTopics: v.optional(v.array(v.string())),
    depthPreference: v.optional(depthPreference),
    curiosityMode: v.optional(curiosityMode),
    deliveryTime: v.optional(v.string()),
    emailEnabled: v.optional(v.boolean()),
    smsEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .unique()
    if (!profile) throw new Error('No learning profile for user')

    // Bound user-supplied input (cost/abuse): these feed generation prompts and are
    // stored, so cap list sizes + per-item length, and validate the delivery time.
    const MAX_ITEMS = 50
    const boundList = (xs?: string[]) =>
      xs?.slice(0, MAX_ITEMS).map((s) => s.trim().slice(0, 80)).filter(Boolean)
    if (args.deliveryTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(args.deliveryTime)) {
      throw new Error('deliveryTime must be in HH:mm format')
    }
    const sanitized = {
      interests: boundList(args.interests),
      avoidTopics: boundList(args.avoidTopics),
      depthPreference: args.depthPreference,
      curiosityMode: args.curiosityMode,
      deliveryTime: args.deliveryTime,
      emailEnabled: args.emailEnabled,
      smsEnabled: args.smsEnabled,
      // A new delivery time moves the cron's wake key so it takes effect today, not
      // a cycle later (the cron also self-corrects on its next run from the zone).
      nextDeliveryAt:
        args.deliveryTime !== undefined
          ? nextDeliveryAtUtc(user.timezone, args.deliveryTime, Date.now())
          : undefined,
    }

    // Strip undefined — patching a field to undefined is not a valid Convex op.
    const updates = Object.fromEntries(
      Object.entries(sanitized).filter(([, value]) => value !== undefined),
    )
    await ctx.db.patch('learningProfiles', profile._id, updates)
    return null
  },
})

/**
 * Union-merge two topic lists, de-duped case-insensitively, existing entries
 * first. The seam (preview claim) may have already seeded `interests` from the
 * topic the user typed — onboarding must ADD to that, never replace it.
 */
function mergeTopics(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((t) => t.toLowerCase()))
  const merged = [...existing]
  for (const raw of incoming) {
    const topic = raw.trim().slice(0, 80)
    if (!topic) continue
    const key = topic.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(topic)
  }
  return merged
}

/**
 * The onboarding write-path. Unlike `update` (the profile editor, which replaces
 * lists wholesale), this MERGES `interests`/`avoidTopics` into whatever is
 * already on the profile — so it never clobbers a non-empty value the seam
 * seeded from the preview — and sets the scalar preferences only when provided.
 *
 * Idempotent + re-enterable by construction: merging is a set-union (re-running
 * a step adds nothing new) and the scalar sets are last-write-wins. Each
 * onboarding step calls this with just its own slice of the profile.
 */
export const applyOnboarding = mutation({
  args: {
    interests: v.optional(v.array(v.string())),
    avoidTopics: v.optional(v.array(v.string())),
    depthPreference: v.optional(depthPreference),
    curiosityMode: v.optional(curiosityMode),
    deliveryTime: v.optional(v.string()),
    emailEnabled: v.optional(v.boolean()),
    smsEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .unique()
    if (!profile) throw new Error('No learning profile for user')

    // Same bounds as `update`: these feed generation prompts and are stored.
    const MAX_ITEMS = 50
    if (
      args.deliveryTime !== undefined &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(args.deliveryTime)
    ) {
      throw new Error('deliveryTime must be in HH:mm format')
    }

    const updates: Record<string, unknown> = {}
    // MERGE list fields — never overwrite a non-empty (e.g. seam-seeded) list.
    if (args.interests !== undefined) {
      updates.interests = mergeTopics(profile.interests, args.interests).slice(0, MAX_ITEMS)
    }
    if (args.avoidTopics !== undefined) {
      updates.avoidTopics = mergeTopics(profile.avoidTopics, args.avoidTopics).slice(0, MAX_ITEMS)
    }
    // SET scalar preferences when the step provided them.
    if (args.depthPreference !== undefined) updates.depthPreference = args.depthPreference
    if (args.curiosityMode !== undefined) updates.curiosityMode = args.curiosityMode
    if (args.deliveryTime !== undefined) updates.deliveryTime = args.deliveryTime
    if (args.emailEnabled !== undefined) updates.emailEnabled = args.emailEnabled
    if (args.smsEnabled !== undefined) updates.smsEnabled = args.smsEnabled

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch('learningProfiles', profile._id, updates)
    }
    return null
  },
})
