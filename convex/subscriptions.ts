import { v } from 'convex/values'
import { query, internalQuery, internalMutation } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { getCurrentUser } from './model/users'

const subscriptionStatus = v.union(
  v.literal('trialing'),
  v.literal('active'),
  v.literal('past_due'),
  v.literal('canceled'),
  v.literal('incomplete'),
)
const planValidator = v.union(v.literal('monthly'), v.literal('annual'))

/**
 * The acting user's subscription row (or null). The client derives the
 * entitlement (trial / active / expired) from this with `entitlementFromSub`,
 * using its own clock — queries can't read the current time.
 */
export const current = query({
  args: {},
  handler: async (ctx): Promise<Doc<'subscriptions'> | null> => {
    const user = await getCurrentUser(ctx)
    if (!user) return null
    return await ctx.db
      .query('subscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', user._id))
      .first()
  },
})

/** Server-side lookup for gating in actions (which can read the real clock). */
export const forUser = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, args): Promise<Doc<'subscriptions'> | null> => {
    return await ctx.db
      .query('subscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId as Id<'users'>))
      .first()
  },
})

/**
 * Activate (or create) a user's subscription from a completed Stripe checkout.
 * Called by the webhook handler — never from the client.
 */
/** Ignore a Stripe event older than the last one we applied (replay / reorder). */
function isStale(existingEventAt: number | undefined, eventCreatedAt: number) {
  return existingEventAt !== undefined && eventCreatedAt < existingEventAt
}

export const activateFromStripe = internalMutation({
  args: {
    userId: v.id('users'),
    stripeCustomerId: v.string(),
    stripeSubscriptionId: v.string(),
    plan: planValidator,
    currentPeriodEnd: v.optional(v.number()),
    eventCreatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('subscriptions')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .first()
    // A replayed checkout event arriving after a cancellation must not re-activate.
    if (existing && isStale(existing.stripeEventAt, args.eventCreatedAt)) return

    const fields = {
      status: 'active' as const,
      stripeCustomerId: args.stripeCustomerId,
      stripeSubscriptionId: args.stripeSubscriptionId,
      plan: args.plan,
      currentPeriodEnd: args.currentPeriodEnd,
      stripeEventAt: args.eventCreatedAt,
    }
    if (existing) {
      await ctx.db.patch('subscriptions', existing._id, fields)
    } else {
      await ctx.db.insert('subscriptions', { userId: args.userId, ...fields })
    }
  },
})

/** Apply a Stripe subscription lifecycle change (updated/deleted/payment_failed). */
export const updateFromStripe = internalMutation({
  args: {
    stripeCustomerId: v.string(),
    status: subscriptionStatus,
    currentPeriodEnd: v.optional(v.number()),
    eventCreatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const sub = await ctx.db
      .query('subscriptions')
      .withIndex('by_stripeCustomerId', (q) =>
        q.eq('stripeCustomerId', args.stripeCustomerId),
      )
      .first()
    if (!sub) return
    // Drop out-of-order events (e.g. a queued 'updated' arriving after 'deleted').
    if (isStale(sub.stripeEventAt, args.eventCreatedAt)) return
    await ctx.db.patch('subscriptions', sub._id, {
      status: args.status,
      stripeEventAt: args.eventCreatedAt,
      ...(args.currentPeriodEnd ? { currentPeriodEnd: args.currentPeriodEnd } : {}),
    })
  },
})
