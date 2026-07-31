import { v } from 'convex/values'
import { internalAction, internalMutation, internalQuery } from './_generated/server'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { sendViaResend } from './email'
import { renderTrialReminderEmail } from '../lib/email/trial-reminder-email'

const DAY_MS = 24 * 60 * 60 * 1000
// Milestones (days left) to nudge a trialing user before the paywall.
const REMINDER_DAYS = [2, 1]
const WINDOW_MS = 2 * DAY_MS
const PAGE_SIZE = 100

type DueTrial = {
  id: Id<'subscriptions'>
  userId: Id<'users'>
  trialEndsAt: number | undefined
  sent: number[]
}

/** Trialing subs whose trial ends within the reminder window. `now` is passed in. */
export const dueTrials = internalQuery({
  args: { now: v.number(), cursor: v.union(v.string(), v.null()) },
  handler: async (
    ctx,
    args,
  ): Promise<{ subs: DueTrial[]; isDone: boolean; cursor: string }> => {
    const res = await ctx.db
      .query('subscriptions')
      .withIndex('by_status_and_trialEndsAt', (q) =>
        q
          .eq('status', 'trialing')
          .gt('trialEndsAt', args.now)
          .lte('trialEndsAt', args.now + WINDOW_MS),
      )
      .paginate({ numItems: PAGE_SIZE, cursor: args.cursor })
    return {
      subs: res.page.map((s) => ({
        id: s._id,
        userId: s.userId,
        trialEndsAt: s.trialEndsAt,
        sent: s.trialReminderDaysSent ?? [],
      })),
      isDone: res.isDone,
      cursor: res.continueCursor,
    }
  },
})

/** Recipient + opt-in + value recap for one user's reminder. */
export const reminderContext = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, args) => {
    const user = await ctx.db.get('users', args.userId)
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique()
    // High cap = effectively "all" for any trial user (7-day window), so the
    // recap's "explored N wonders" is accurate rather than clamped at 50.
    const articles = await ctx.db
      .query('articles')
      .withIndex('by_userId_and_createdAt', (q) => q.eq('userId', args.userId))
      .take(500)

    const freq = new Map<string, number>()
    for (const a of articles) for (const t of a.tags) freq.set(t, (freq.get(t) ?? 0) + 1)
    const topics = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([t]) => t)

    return {
      email: user?.email ?? null,
      emailEnabled: profile?.emailEnabled ?? false,
      articleCount: articles.length,
      topics,
    }
  },
})

/** Record that a milestone reminder went out (idempotent). */
export const markReminded = internalMutation({
  args: { subId: v.id('subscriptions'), daysLeft: v.number() },
  handler: async (ctx, args) => {
    const sub = await ctx.db.get('subscriptions', args.subId)
    if (!sub) return
    const sent = sub.trialReminderDaysSent ?? []
    if (sent.includes(args.daysLeft)) return
    await ctx.db.patch('subscriptions', args.subId, {
      trialReminderDaysSent: [...sent, args.daysLeft],
    })
  },
})

/**
 * Cron entrypoint: email trial-ending nudges. Walks trialing subs ending within
 * the window one bounded page at a time; for each milestone (2 / 1 days left) not
 * yet sent, sends the reminder (respecting email opt-in) and records it. Marking
 * after a successful send means a transient failure simply retries next day while
 * still in the window.
 */
export const sendTrialReminders = internalAction({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args): Promise<void> => {
    const now = Date.now()
    const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
    const page = await ctx.runQuery(internal.trialReminders.dueTrials, {
      now,
      cursor: args.cursor ?? null,
    })

    for (const sub of page.subs) {
      if (sub.trialEndsAt == null) continue
      const daysLeft = Math.max(1, Math.ceil((sub.trialEndsAt - now) / DAY_MS))
      if (!REMINDER_DAYS.includes(daysLeft) || sub.sent.includes(daysLeft)) continue

      const cx = await ctx.runQuery(internal.trialReminders.reminderContext, {
        userId: sub.userId,
      })
      if (!cx.emailEnabled || !cx.email) continue

      const { subject, html } = renderTrialReminderEmail(
        { daysLeft, articleCount: cx.articleCount, topics: cx.topics },
        `${appUrl}/paywall`,
        `${appUrl}/profile`,
      )
      const result = await sendViaResend({
        to: cx.email,
        subject,
        html,
        idempotencyKey: `trial-${sub.id}-${daysLeft}`,
      })
      if (result.ok) {
        await ctx.runMutation(internal.trialReminders.markReminded, {
          subId: sub.id,
          daysLeft,
        })
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(1000, internal.trialReminders.sendTrialReminders, {
        cursor: page.cursor,
      })
    }
  },
})
