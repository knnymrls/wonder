import { v } from 'convex/values'
import { internalAction, internalMutation } from './_generated/server'
import { internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { renderArticleEmail, type ArticleEmailInput } from '../lib/email/article-email'
import { renderArticleSms } from '../lib/sms/article-sms'
import { captureServer, captureServerException } from './model/analytics'
import { currentStreakDays } from './model/streak'

type Claim =
  | { proceed: false; reason: string }
  | {
      proceed: true
      deliveryId: Id<'deliveries'>
      email: string
      // The reader's current streak (incl. today's article) — drives the
      // loss-aversion framing in the subject line.
      streak: number
      article: ArticleEmailInput & { id: Id<'articles'> }
    }

const DELIVERED = new Set(['sent', 'delivered', 'opened', 'clicked'])

/**
 * Atomically (one transaction) check eligibility + dedup, then claim a 'pending'
 * delivery. This is the lock that prevents a double-send race: a concurrent call
 * sees the 'pending' row and backs off. A prior 'failed' attempt does NOT block —
 * it can be retried. Returns the content so the action can render without a
 * second read.
 */
export const claimEmailDelivery = internalMutation({
  args: { userId: v.id('users'), articleId: v.id('articles') },
  handler: async (ctx, args): Promise<Claim> => {
    const user = await ctx.db.get('users', args.userId)
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique()
    const article = await ctx.db.get('articles', args.articleId)

    if (!profile?.emailEnabled) return { proceed: false, reason: 'email disabled' }
    if (!user?.email) return { proceed: false, reason: 'no email' }
    if (!article || article.userId !== args.userId) {
      return { proceed: false, reason: 'no article' }
    }

    const prior = await ctx.db
      .query('deliveries')
      .withIndex('by_userId_and_articleId_and_channel', (q) =>
        q.eq('userId', args.userId).eq('articleId', args.articleId).eq('channel', 'email'),
      )
      .order('desc')
      .take(10)
    if (prior.some((d) => DELIVERED.has(d.status))) {
      return { proceed: false, reason: 'already sent' }
    }
    if (prior.some((d) => d.status === 'pending')) {
      return { proceed: false, reason: 'in flight' }
    }

    const deliveryId = await ctx.db.insert('deliveries', {
      userId: args.userId,
      articleId: args.articleId,
      channel: 'email',
      status: 'pending',
    })
    const streak = await currentStreakDays(ctx, args.userId, Date.now())
    return {
      proceed: true,
      deliveryId,
      email: user.email,
      streak,
      article: {
        id: article._id,
        title: article.title,
        subtitle: article.subtitle,
        sections: article.sections,
        takeaways: article.takeaways,
        conversationSpark: article.conversationSpark,
        readingTimeMinutes: article.readingTimeMinutes,
        tags: article.tags,
        media: article.media,
      },
    }
  },
})

export const finalizeDelivery = internalMutation({
  args: {
    deliveryId: v.id('deliveries'),
    status: v.union(v.literal('sent'), v.literal('failed')),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch('deliveries', args.deliveryId, {
      status: args.status,
      sentAt: args.status === 'sent' ? Date.now() : undefined,
      error: args.error,
    })
    // Central place every channel funnels through — emit notification_sent once
    // per successful send (scheduled; a mutation can't call the network itself).
    if (args.status === 'sent') {
      const d = await ctx.db.get('deliveries', args.deliveryId)
      if (d) {
        await ctx.scheduler.runAfter(0, internal.delivery.trackNotificationSent, {
          userId: d.userId,
          articleId: d.articleId,
          channel: d.channel,
        })
      }
    }
  },
})

/** Capture notification_sent out-of-band, keyed to the Clerk person. */
export const trackNotificationSent = internalAction({
  args: {
    userId: v.id('users'),
    articleId: v.id('articles'),
    channel: v.union(v.literal('email'), v.literal('sms'), v.literal('push')),
  },
  handler: async (ctx, args) => {
    const distinctId = await ctx.runQuery(internal.users.clerkIdFor, {
      userId: args.userId,
    })
    if (!distinctId) return
    await captureServer({
      distinctId,
      event: 'notification_sent',
      properties: { channel: args.channel, article_id: args.articleId },
    })
  },
})

/**
 * Email a generated article to its owner via Resend. Internal — scheduled after
 * generation (and by the future daily cron). The claim mutation enforces opt-in,
 * single-recipient, and once-only delivery; this action just renders + sends.
 */
export const sendArticleEmail = internalAction({
  args: { userId: v.id('users'), articleId: v.id('articles') },
  handler: async (ctx, args): Promise<{ sent: boolean; reason?: string }> => {
    const apiKey = process.env.RESEND_API_KEY
    const from = process.env.EMAIL_FROM ?? 'Wonder <onboarding@resend.dev>'
    const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
    if (!apiKey) return { sent: false, reason: 'RESEND_API_KEY not set' }

    const claim = await ctx.runMutation(internal.delivery.claimEmailDelivery, {
      userId: args.userId,
      articleId: args.articleId,
    })
    if (!claim.proceed) return { sent: false, reason: claim.reason }

    const manageUrl = `${appUrl}/profile`
    // `launch=app` marks this as an "open in the app" deep link. On platforms that
    // support PWA link capturing (Android/desktop, via the manifest's launch_handler
    // + handle_links) an installed Wonder PWA opens it in-app and reuses its window;
    // everywhere else it falls back to the browser. The article page detects which
    // surface it actually landed on (display-mode) and records it on the click.
    const { subject, html } = renderArticleEmail(
      claim.article,
      `${appUrl}/article/${claim.article.id}?src=email&launch=app`,
      manageUrl,
      claim.streak,
    )

    let ok = false
    let storedError: string | undefined
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `article-email-${args.userId}-${args.articleId}`,
        },
        body: JSON.stringify({
          from,
          to: [claim.email],
          subject,
          html,
          headers: { 'List-Unsubscribe': `<${manageUrl}>` },
        }),
      })
      ok = res.ok
      if (!ok) {
        // Full detail (may echo the address) to logs only; store a clean code.
        console.error(`Resend send failed ${res.status}: ${(await res.text()).slice(0, 300)}`)
        storedError = `Resend ${res.status}`
      }
    } catch (err) {
      console.error('Resend send error', err)
      await captureServerException(err, { context: { source: 'delivery_email' } })
      storedError = 'send failed'
    }

    await ctx.runMutation(internal.delivery.finalizeDelivery, {
      deliveryId: claim.deliveryId,
      status: ok ? 'sent' : 'failed',
      error: storedError,
    })
    return ok ? { sent: true } : { sent: false, reason: storedError }
  },
})

type SmsClaim =
  | { proceed: false; reason: string }
  | {
      proceed: true
      deliveryId: Id<'deliveries'>
      phone: string
      article: { id: Id<'articles'>; title: string; readingTimeMinutes: number }
    }

/**
 * SMS sibling of claimEmailDelivery: same atomic eligibility + dedup + 'pending'
 * claim, gated on `smsEnabled` + a phone number, scoped to the 'sms' channel (so
 * it's independent of the email send). Returns the teaser fields.
 */
export const claimSmsDelivery = internalMutation({
  args: { userId: v.id('users'), articleId: v.id('articles') },
  handler: async (ctx, args): Promise<SmsClaim> => {
    const user = await ctx.db.get('users', args.userId)
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique()
    const article = await ctx.db.get('articles', args.articleId)

    if (!profile?.smsEnabled) return { proceed: false, reason: 'sms disabled' }
    if (!user?.phone) return { proceed: false, reason: 'no phone' }
    if (!article || article.userId !== args.userId) {
      return { proceed: false, reason: 'no article' }
    }

    const prior = await ctx.db
      .query('deliveries')
      .withIndex('by_userId_and_articleId_and_channel', (q) =>
        q.eq('userId', args.userId).eq('articleId', args.articleId).eq('channel', 'sms'),
      )
      .order('desc')
      .take(10)
    if (prior.some((d) => DELIVERED.has(d.status))) {
      return { proceed: false, reason: 'already sent' }
    }
    if (prior.some((d) => d.status === 'pending')) {
      return { proceed: false, reason: 'in flight' }
    }

    const deliveryId = await ctx.db.insert('deliveries', {
      userId: args.userId,
      articleId: args.articleId,
      channel: 'sms',
      status: 'pending',
    })
    return {
      proceed: true,
      deliveryId,
      phone: user.phone,
      article: {
        id: article._id,
        title: article.title,
        readingTimeMinutes: article.readingTimeMinutes,
      },
    }
  },
})

/**
 * Text a generated article's teaser to its owner via Twilio. Internal — scheduled
 * alongside sendArticleEmail. Dormant until Twilio creds are set (returns early,
 * before claiming a delivery row), so it safely no-ops until SMS is provisioned.
 * The claim mutation enforces opt-in, single-recipient, once-only delivery.
 */
export const sendArticleSms = internalAction({
  args: { userId: v.id('users'), articleId: v.id('articles') },
  handler: async (ctx, args): Promise<{ sent: boolean; reason?: string }> => {
    const sid = process.env.TWILIO_ACCOUNT_SID
    const token = process.env.TWILIO_AUTH_TOKEN
    const from = process.env.TWILIO_FROM
    const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
    // Gate BEFORE claiming so an unconfigured deployment never creates delivery
    // rows — this is what keeps SMS dormant until Twilio creds are provisioned.
    if (!sid || !token || !from) {
      return { sent: false, reason: 'twilio env not configured' }
    }

    const claim = await ctx.runMutation(internal.delivery.claimSmsDelivery, {
      userId: args.userId,
      articleId: args.articleId,
    })
    if (!claim.proceed) return { sent: false, reason: claim.reason }

    const body = renderArticleSms(claim.article, `${appUrl}/article/${claim.article.id}?src=sms`)

    // Twilio REST API via fetch (the Node SDK can't run in Convex's V8 runtime —
    // same reason the email path uses fetch to Resend).
    let ok = false
    let storedError: string | undefined
    try {
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ To: claim.phone, From: from, Body: body }).toString(),
        },
      )
      ok = res.ok
      if (!ok) {
        console.error(`Twilio send failed ${res.status}: ${(await res.text()).slice(0, 300)}`)
        storedError = `Twilio ${res.status}`
      }
    } catch (err) {
      console.error('Twilio send error', err)
      await captureServerException(err, { context: { source: 'delivery_sms' } })
      storedError = 'send failed'
    }

    await ctx.runMutation(internal.delivery.finalizeDelivery, {
      deliveryId: claim.deliveryId,
      status: ok ? 'sent' : 'failed',
      error: storedError,
    })
    return ok ? { sent: true } : { sent: false, reason: storedError }
  },
})

type PushClaim =
  | { proceed: false; reason: string }
  | {
      proceed: true
      deliveryId: Id<'deliveries'>
      streak: number
      article: { id: Id<'articles'>; title: string; subtitle: string }
    }

/**
 * Push sibling of claimEmailDelivery: same atomic eligibility + dedup + 'pending'
 * claim, gated on pushEnabled, scoped to the 'push' channel. The endpoints are
 * read separately by the (Node) send action via pushSubscriptions.listForUser.
 */
export const claimPushDelivery = internalMutation({
  args: { userId: v.id('users'), articleId: v.id('articles') },
  handler: async (ctx, args): Promise<PushClaim> => {
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique()
    const article = await ctx.db.get('articles', args.articleId)

    if (!profile?.pushEnabled) return { proceed: false, reason: 'push disabled' }
    if (!article || article.userId !== args.userId) {
      return { proceed: false, reason: 'no article' }
    }

    const prior = await ctx.db
      .query('deliveries')
      .withIndex('by_userId_and_articleId_and_channel', (q) =>
        q.eq('userId', args.userId).eq('articleId', args.articleId).eq('channel', 'push'),
      )
      .order('desc')
      .take(10)
    if (prior.some((d) => DELIVERED.has(d.status))) {
      return { proceed: false, reason: 'already sent' }
    }
    if (prior.some((d) => d.status === 'pending')) {
      return { proceed: false, reason: 'in flight' }
    }

    const deliveryId = await ctx.db.insert('deliveries', {
      userId: args.userId,
      articleId: args.articleId,
      channel: 'push',
      status: 'pending',
    })
    const streak = await currentStreakDays(ctx, args.userId, Date.now())
    return {
      proceed: true,
      deliveryId,
      streak,
      article: { id: article._id, title: article.title, subtitle: article.subtitle },
    }
  },
})
