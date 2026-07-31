import { v } from 'convex/values'
import {
  internalMutation,
  internalQuery,
  mutation,
  type MutationCtx,
} from './_generated/server'
import type { Id } from './_generated/dataModel'
import { requireCurrentUser } from './model/users'

/** Flip the profile's pushEnabled flag (mirrors how the delivery cron reads it). */
async function setPushEnabled(ctx: MutationCtx, userId: Id<'users'>, enabled: boolean) {
  const profile = await ctx.db
    .query('learningProfiles')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique()
  if (profile && profile.pushEnabled !== enabled) {
    await ctx.db.patch('learningProfiles', profile._id, { pushEnabled: enabled })
  }
}

/**
 * Upsert a Web Push subscription for the signed-in user (keyed by endpoint, so a
 * re-subscribe refreshes keys rather than duplicating) and turn pushEnabled on.
 */
export const save = mutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const user = await requireCurrentUser(ctx)
    const existing = await ctx.db
      .query('pushSubscriptions')
      .withIndex('by_endpoint', (q) => q.eq('endpoint', args.endpoint))
      .unique()
    if (existing) {
      await ctx.db.patch('pushSubscriptions', existing._id, {
        userId: user._id,
        p256dh: args.p256dh,
        auth: args.auth,
      })
    } else {
      await ctx.db.insert('pushSubscriptions', {
        userId: user._id,
        endpoint: args.endpoint,
        p256dh: args.p256dh,
        auth: args.auth,
        createdAt: Date.now(),
      })
    }
    await setPushEnabled(ctx, user._id, true)
    return null
  },
})

/**
 * Remove a subscription (this device unsubscribed). Turns pushEnabled off when
 * the user has no subscriptions left, so the toggle reflects reality.
 */
export const remove = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const user = await requireCurrentUser(ctx)
    const sub = await ctx.db
      .query('pushSubscriptions')
      .withIndex('by_endpoint', (q) => q.eq('endpoint', args.endpoint))
      .unique()
    if (sub && sub.userId === user._id) await ctx.db.delete('pushSubscriptions', sub._id)

    const remaining = await ctx.db
      .query('pushSubscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .take(1)
    if (remaining.length === 0) await setPushEnabled(ctx, user._id, false)
    return null
  },
})

export type StoredPushSubscription = {
  id: Id<'pushSubscriptions'>
  endpoint: string
  p256dh: string
  auth: string
}

/** A user's push subscriptions — read by the (Node) send action. */
export const listForUser = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, args): Promise<StoredPushSubscription[]> => {
    const subs = await ctx.db
      .query('pushSubscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .collect()
    return subs.map((s) => ({ id: s._id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }))
  },
})

/** Prune a subscription the push service reported gone (404/410). */
export const deleteSubscription = internalMutation({
  args: { subscriptionId: v.id('pushSubscriptions') },
  handler: async (ctx, args): Promise<void> => {
    await ctx.db.delete('pushSubscriptions', args.subscriptionId)
  },
})
