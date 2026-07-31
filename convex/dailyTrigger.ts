import { v } from 'convex/values'
import { action, internalQuery } from './_generated/server'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { entitlementFromSub } from '../lib/entitlement'
import { localDateKey } from '../lib/time'

// Manual "generate now" complements the overnight cron (dailyCron): it's how a
// user gets their first article before their delivery hour. It shares the cron's
// per-local-day claim so repeated clicks/tabs can't generate duplicate dailies.
const COOLDOWN_MS = 6 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** The user's most recent daily article within the window, if any. */
export const recentDaily = internalQuery({
  args: { userId: v.id('users'), sinceMs: v.number() },
  handler: async (ctx, args): Promise<Id<'articles'> | null> => {
    const recent = await ctx.db
      .query('articles')
      .withIndex('by_userId_and_source_and_createdAt', (q) =>
        q.eq('userId', args.userId).eq('source', 'daily').gte('createdAt', args.sinceMs),
      )
      .take(1)
    return recent[0]?._id ?? null
  },
})

/**
 * On-demand "generate today's article" for the signed-in user — the manual
 * counterpart to the overnight cron (dailyCron), used by the home empty state.
 * Resolves identity server-side via users.current. Idempotent within a cooldown
 * window so repeated clicks don't run up OpenAI spend. Returns null if there's
 * no novel topic.
 */
export const requestDailyArticle = action({
  args: {},
  handler: async (ctx): Promise<{ articleId: Id<'articles'> } | null> => {
    const user = await ctx.runQuery(api.users.current)
    if (!user) throw new Error('Not authenticated')

    // Gate on entitlement (real clock — actions can read time).
    const sub = await ctx.runQuery(internal.subscriptions.forUser, { userId: user._id })
    if (entitlementFromSub(sub, Date.now()).state === 'expired') {
      throw new Error('Your free trial has ended — subscribe to keep generating.')
    }

    const existing: Id<'articles'> | null = await ctx.runQuery(
      internal.dailyTrigger.recentDaily,
      { userId: user._id, sinceMs: Date.now() - COOLDOWN_MS },
    )
    if (existing) return { articleId: existing }

    const dateKey = localDateKey(user.timezone, Date.now())
    const claimed = await ctx.runMutation(internal.dailyCron.claimDailySlot, {
      userId: user._id,
      dateKey,
    })
    if (!claimed) {
      const today: Id<'articles'> | null = await ctx.runQuery(
        internal.dailyTrigger.recentDaily,
        { userId: user._id, sinceMs: Date.now() - DAY_MS },
      )
      return today ? { articleId: today } : null
    }

    let result: { articleId: Id<'articles'> } | null
    try {
      result = await ctx.runAction(internal.generation.runDailyForUser, {
        userId: user._id,
      })
    } catch (err) {
      await ctx.runMutation(internal.dailyCron.releaseDailySlot, {
        userId: user._id,
        dateKey,
      })
      throw err
    }
    if (!result) {
      await ctx.runMutation(internal.dailyCron.releaseDailySlot, {
        userId: user._id,
        dateKey,
      })
      return null
    }

    // Deliver the fresh article (each channel no-ops if opted out / already sent;
    // SMS also no-ops until Twilio is configured).
    await ctx.scheduler.runAfter(0, internal.delivery.sendArticleEmail, {
      userId: user._id,
      articleId: result.articleId,
    })
    await ctx.scheduler.runAfter(0, internal.delivery.sendArticleSms, {
      userId: user._id,
      articleId: result.articleId,
    })
    await ctx.scheduler.runAfter(0, internal.push.sendArticlePush, {
      userId: user._id,
      articleId: result.articleId,
    })
    return result
  },
})
