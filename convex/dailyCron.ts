import { v } from 'convex/values'
import {
  internalAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from './_generated/server'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { entitlementFromSub } from '../lib/entitlement'
import { GENERATION_LEAD_MS, localDateKey, nextDeliveryAtUtc } from '../lib/time'
import { rateLimiter } from './rateLimits'
import { captureServerException } from './model/analytics'

// Skip a user if they already have a daily article from the last ~20h, so a
// re-run (or an on-demand generate earlier that day) doesn't double-generate.
const ALREADY_TODAY_MS = 20 * 60 * 60 * 1000

// Max profiles drained per cron tick. The due set is normally tiny (only users
// whose delivery minute just arrived); this bounds reads on the rare minute many
// share a time, and the batch reschedules itself to drain the rest.
const PAGE_SIZE = 100

type DueProfile = {
  profileId: Id<'learningProfiles'>
  userId: Id<'users'>
  timezone?: string
  deliveryTime: string
  /** The stored wake key (next delivery instant), or null if not yet backfilled. */
  targetAt: number | null
}

/**
 * Profiles whose next delivery is within the generation lead (i.e. due to wake
 * now), read via the `by_nextDeliveryAt` index — so the cron touches only due
 * users instead of scanning everyone. Joins each profile's user for the timezone.
 */
export const dueProfiles = internalQuery({
  args: { dueBy: v.number() },
  handler: async (ctx, args): Promise<DueProfile[]> => {
    const profiles = await ctx.db
      .query('learningProfiles')
      .withIndex('by_nextDeliveryAt', (q) => q.lte('nextDeliveryAt', args.dueBy))
      .take(PAGE_SIZE)
    return await Promise.all(
      profiles.map(async (p): Promise<DueProfile> => {
        const user = await ctx.db.get('users', p.userId)
        return {
          profileId: p._id,
          userId: p.userId,
          timezone: user?.timezone,
          deliveryTime: p.deliveryTime,
          targetAt: p.nextDeliveryAt ?? null,
        }
      }),
    )
  },
})

/** Advance (or backfill) a profile's wake key to its next delivery instant. */
export const setNextDeliveryAt = internalMutation({
  args: { profileId: v.id('learningProfiles'), nextDeliveryAt: v.number() },
  handler: async (ctx, args): Promise<void> => {
    await ctx.db.patch('learningProfiles', args.profileId, {
      nextDeliveryAt: args.nextDeliveryAt,
    })
  },
})

/**
 * One-time backfill: set `nextDeliveryAt` on profiles that predate the field so
 * the indexed cron picks them up. Idempotent — skips profiles already set. Run
 * via `npx convex run dailyCron:backfillNextDeliveryAt` after deploy.
 */
export const backfillNextDeliveryAt = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ updated: number }> => {
    const now = Date.now()
    const profiles = await ctx.db.query('learningProfiles').collect()
    let updated = 0
    for (const p of profiles) {
      if (p.nextDeliveryAt != null) continue
      const user = await ctx.db.get('users', p.userId)
      await ctx.db.patch('learningProfiles', p._id, {
        nextDeliveryAt: nextDeliveryAtUtc(user?.timezone, p.deliveryTime, now),
      })
      updated++
    }
    return { updated }
  },
})

/**
 * Atomically claim today's generation slot for a user. The unique (userId, dateKey)
 * check + insert runs in one transaction, so two concurrent jobs (cron retry, or a
 * double dispatch) can't both claim — only one proceeds to paid generation. Also
 * consumes the global daily ceiling, so a fan-out/retry bug can't blow the budget.
 * Returns false if already claimed or the global cap is hit.
 */
export const claimDailySlot = internalMutation({
  args: { userId: v.id('users'), dateKey: v.string() },
  handler: async (ctx, args): Promise<boolean> => {
    const existing = await ctx.db
      .query('dailyRuns')
      .withIndex('by_userId_and_dateKey', (q) =>
        q.eq('userId', args.userId).eq('dateKey', args.dateKey),
      )
      .first()
    if (existing) return false

    const { ok } = await rateLimiter.limit(ctx, 'dailyGenerationGlobal')
    if (!ok) return false

    await ctx.db.insert('dailyRuns', {
      userId: args.userId,
      dateKey: args.dateKey,
      createdAt: Date.now(),
    })
    return true
  },
})

/**
 * Release a claimed slot so a FAILED generation can be retried rather than
 * forfeiting the day to an empty claim. Deletes only the exact (userId, dateKey)
 * row. Retries are naturally bounded — pre-gen and send-time each try once, so a
 * persistently-failing user attempts at most twice, then the day is forfeit.
 * Only called after a throw (nothing persisted), so it never drops a real article.
 */
export const releaseDailySlot = internalMutation({
  args: { userId: v.id('users'), dateKey: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const row = await ctx.db
      .query('dailyRuns')
      .withIndex('by_userId_and_dateKey', (q) =>
        q.eq('userId', args.userId).eq('dateKey', args.dateKey),
      )
      .first()
    if (row) await ctx.db.delete('dailyRuns', row._id)
  },
})

/**
 * Per-minute cron entrypoint: drain the profiles whose delivery is within the
 * generation lead (read via the `by_nextDeliveryAt` index — only due users, not
 * a full scan). For each: advance its wake key first (so a retry/next drain
 * won't reprocess), then PRE-GENERATE now and schedule the email for the exact
 * delivery instant. Pre-generating means the article is already written when the
 * minute arrives, so the email lands on time. The user's local date is the
 * per-day idempotency key, so "one per day" means one per *their* day.
 */
export const runDailyBatch = internalAction({
  args: {},
  handler: async (ctx): Promise<void> => {
    const now = Date.now()
    const due = await ctx.runQuery(internal.dailyCron.dueProfiles, {
      dueBy: now + GENERATION_LEAD_MS,
    })
    for (const p of due) {
      // Advance (or backfill) the wake key to the next future occurrence first.
      const after = Math.max(now, p.targetAt ?? now)
      await ctx.runMutation(internal.dailyCron.setNextDeliveryAt, {
        profileId: p.profileId,
        nextDeliveryAt: nextDeliveryAtUtc(p.timezone, p.deliveryTime, after),
      })
      // No stored target → this was an un-backfilled profile we just initialized;
      // it isn't actually due, so don't generate this round.
      if (p.targetAt == null) continue

      const dateKey = localDateKey(p.timezone, p.targetAt)
      await ctx.scheduler.runAfter(0, internal.dailyCron.generateDailyForOneUser, {
        userId: p.userId,
        dateKey,
      })
      // Send at the exact delivery instant. runAt in the past (a missed/late
      // tick) runs immediately, so the article still goes out.
      await ctx.scheduler.runAt(p.targetAt, internal.dailyCron.sendDailyForOneUser, {
        userId: p.userId,
        dateKey,
      })
    }
    // Drained a full page — there may be more due right now; come back for them.
    if (due.length === PAGE_SIZE) {
      await ctx.scheduler.runAfter(1000, internal.dailyCron.runDailyBatch, {})
    }
  },
})

/**
 * Ensure today's daily article exists for one user, returning its id (or null if
 * skipped). Gates on entitlement (expired trials get nothing), returns the
 * existing article if they already have today's, else claims an atomic per-day
 * slot BEFORE any paid work — so a concurrent job or retry can't double-spend —
 * and generates. If generation THROWS (OpenAI timeout, invalid JSON, no
 * candidates, embedding failure), nothing was persisted, so we release the claim
 * and let the send-time fallback (or next tick) retry instead of forfeiting the
 * day to an empty claim. A clean `null` now means only one thing — the user has
 * no learning profile yet (onboarding incomplete), so there's nothing to generate
 * and nothing to retry; the claim is safely held. (Topic novelty no longer skips:
 * runDailyForUser always returns an article when a profile exists — see
 * selectCandidate's most-novel fallback.) `dateKey` is the user's LOCAL date.
 */
async function ensureDailyArticle(
  ctx: ActionCtx,
  userId: Id<'users'>,
  dateKey: string,
): Promise<Id<'articles'> | null> {
  const sub = await ctx.runQuery(internal.subscriptions.forUser, { userId })
  if (entitlementFromSub(sub, Date.now()).state === 'expired') return null

  const existing = await ctx.runQuery(internal.dailyTrigger.recentDaily, {
    userId,
    sinceMs: Date.now() - ALREADY_TODAY_MS,
  })
  if (existing) return existing

  const claimed = await ctx.runMutation(internal.dailyCron.claimDailySlot, {
    userId,
    dateKey,
  })
  if (!claimed) return null

  try {
    const result = await ctx.runAction(internal.generation.runDailyForUser, { userId })
    return result?.articleId ?? null
  } catch (err) {
    // Generation threw after the slot was claimed but before anything persisted.
    // Release the claim so a retry can regenerate, report it to Error Tracking,
    // then rethrow so the failure is logged (Convex marks the scheduled job failed).
    await ctx.runMutation(internal.dailyCron.releaseDailySlot, { userId, dateKey })
    await captureServerException(err, { context: { source: 'daily_generation', userId, dateKey } })
    throw err
  }
}

/**
 * Pre-generate (don't send): runs in the lead window so the article is ready
 * before the delivery minute. Errors here fail only this user's scheduled job.
 */
export const generateDailyForOneUser = internalAction({
  args: { userId: v.id('users'), dateKey: v.string() },
  handler: async (ctx, args): Promise<void> => {
    await ensureDailyArticle(ctx, args.userId, args.dateKey)
  },
})

/**
 * Send at the exact delivery minute. The article was normally pre-generated, so
 * this just emails it; ensureDailyArticle is a fallback that generates first if
 * it's somehow missing (pre-gen skipped/failed, or a sub-lead-time delivery).
 * sendArticleEmail is idempotent, so repeated in-window ticks send once.
 */
export const sendDailyForOneUser = internalAction({
  args: { userId: v.id('users'), dateKey: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const articleId = await ensureDailyArticle(ctx, args.userId, args.dateKey)
    if (articleId) {
      // Each channel is opt-in gated + idempotent; SMS no-ops until Twilio is
      // set, push until VAPID keys are set.
      await ctx.scheduler.runAfter(0, internal.delivery.sendArticleEmail, {
        userId: args.userId,
        articleId,
      })
      await ctx.scheduler.runAfter(0, internal.delivery.sendArticleSms, {
        userId: args.userId,
        articleId,
      })
      await ctx.scheduler.runAfter(0, internal.push.sendArticlePush, {
        userId: args.userId,
        articleId,
      })
    }
  },
})
