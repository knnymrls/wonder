'use node'

import webpush from 'web-push'
import { v } from 'convex/values'
import { internalAction } from './_generated/server'
import { internal } from './_generated/api'
import { pushTitleWithStreak } from '../lib/streak-copy'

/**
 * Web Push a generated article's teaser to all of the owner's subscribed devices.
 * Runs in the Node runtime (the web-push lib needs Node crypto — same reason
 * stripe.ts is 'use node'). Dormant until VAPID keys are set: returns BEFORE
 * claiming, so an unconfigured deployment creates no delivery rows. Dead
 * subscriptions (404/410 from the push service) are pruned. Idempotent via the
 * per-(user, article, push) delivery claim.
 */
export const sendArticlePush = internalAction({
  args: { userId: v.id('users'), articleId: v.id('articles') },
  handler: async (ctx, args): Promise<{ sent: number; reason?: string }> => {
    const publicKey = process.env.VAPID_PUBLIC_KEY
    const privateKey = process.env.VAPID_PRIVATE_KEY
    const subject = process.env.VAPID_SUBJECT ?? 'mailto:hello@joinfindu.com'
    const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
    if (!publicKey || !privateKey) return { sent: 0, reason: 'vapid not configured' }

    const claim = await ctx.runMutation(internal.delivery.claimPushDelivery, {
      userId: args.userId,
      articleId: args.articleId,
    })
    if (!claim.proceed) return { sent: 0, reason: claim.reason }

    const subs = await ctx.runQuery(internal.pushSubscriptions.listForUser, {
      userId: args.userId,
    })

    webpush.setVapidDetails(subject, publicKey, privateKey)
    const payload = JSON.stringify({
      title: pushTitleWithStreak(claim.streak),
      body: claim.article.title,
      url: `${appUrl}/article/${claim.article.id}?src=push`,
    })

    let sent = 0
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        )
        sent++
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        // 404/410 = the browser dropped this subscription; prune it.
        if (status === 404 || status === 410) {
          await ctx.runMutation(internal.pushSubscriptions.deleteSubscription, {
            subscriptionId: sub.id,
          })
        } else {
          console.error('web-push send failed', status ?? '', err instanceof Error ? err.message : err)
        }
      }
    }

    await ctx.runMutation(internal.delivery.finalizeDelivery, {
      deliveryId: claim.deliveryId,
      status: sent > 0 ? 'sent' : 'failed',
      error: sent > 0 ? undefined : 'no push delivered',
    })
    return { sent }
  },
})
