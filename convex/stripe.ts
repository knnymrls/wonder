'use node'

import Stripe from 'stripe'
import { v } from 'convex/values'
import { action, internalAction } from './_generated/server'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { priceVariant, PRICE_VARIANTS } from '../lib/pricing'
import { captureServer, captureServerException } from './model/analytics'

type Plan = 'monthly' | 'annual'

function client(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set on the Convex deployment')
  return new Stripe(key)
}

function priceFor(plan: Plan): string {
  const id =
    plan === 'monthly'
      ? process.env.STRIPE_PRICE_MONTHLY
      : process.env.STRIPE_PRICE_ANNUAL
  if (!id) throw new Error(`Stripe price id for ${plan} is not set`)
  return id
}

/**
 * Resolve the monthly Stripe Price ID for the user's price-experiment variant.
 * CRITICAL fallback: before the 3 variant prices are configured in
 * Stripe/Convex, an unset/empty variant var falls back to the existing single
 * STRIPE_PRICE_MONTHLY so checkout keeps working. Annual is unaffected.
 */
function monthlyPriceId(userId: string): string {
  const variant = priceVariant(userId) // 'v499' | 'v699' | 'v999'
  const envKey = PRICE_VARIANTS[variant].envKey // 'STRIPE_PRICE_MONTHLY_499' | _699 | _999
  const variantId = process.env[envKey]
  const id = variantId || process.env.STRIPE_PRICE_MONTHLY
  if (!id) throw new Error('Stripe price id for monthly is not set')
  return id
}

const appUrl = () => process.env.APP_URL ?? 'http://localhost:3000'

const idOf = (x: string | { id: string } | null | undefined): string | null =>
  typeof x === 'string' ? x : (x?.id ?? null)

/** Create a Stripe Checkout session for the signed-in user; returns its URL. */
export const createCheckoutSession = action({
  args: { plan: v.union(v.literal('monthly'), v.literal('annual')) },
  handler: async (ctx, args): Promise<{ url: string }> => {
    const user = await ctx.runQuery(api.users.current)
    if (!user) throw new Error('Not authenticated')
    // Clerk user id — carried through Stripe so webhook-side analytics attach to
    // the same PostHog person the browser identifies (see model/analytics.ts).
    const identity = await ctx.auth.getUserIdentity()
    const sub = await ctx.runQuery(internal.subscriptions.forUser, {
      userId: user._id,
    })

    const metadata: Record<string, string> = {
      userId: user._id,
      plan: args.plan,
      ...(identity?.subject ? { clerkUserId: identity.subject } : {}),
      // The monthly price-experiment variant ($4.99/$6.99/$9.99) so the server
      // conversion event carries it — no need for a second client-side event.
      ...(args.plan === 'monthly'
        ? { priceVariant: String(PRICE_VARIANTS[priceVariant(user._id)].cents) }
        : {}),
    }

    const stripe = client()
    // Monthly uses the user's sticky price-experiment variant (with fallback to
    // the single STRIPE_PRICE_MONTHLY); annual is unchanged.
    const priceId =
      args.plan === 'monthly' ? monthlyPriceId(user._id) : priceFor('annual')
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl()}/home?subscribed=1`,
      cancel_url: `${appUrl()}/paywall`,
      // Reuse the existing customer if they've paid before; else seed by email.
      ...(sub?.stripeCustomerId
        ? { customer: sub.stripeCustomerId }
        : user.email
          ? { customer_email: user.email }
          : {}),
      client_reference_id: user._id,
      metadata,
      // Mirror onto the subscription so later lifecycle events (canceled/past_due)
      // carry the same clerkUserId without a metadata round-trip.
      subscription_data: { metadata },
      allow_promotion_codes: true,
    })
    if (!session.url) throw new Error('Stripe did not return a checkout URL')
    return { url: session.url }
  },
})

/** Stripe billing portal for managing/canceling — returns its URL. */
export const createPortalSession = action({
  args: {},
  handler: async (ctx): Promise<{ url: string }> => {
    const user = await ctx.runQuery(api.users.current)
    if (!user) throw new Error('Not authenticated')
    const sub = await ctx.runQuery(internal.subscriptions.forUser, {
      userId: user._id,
    })
    if (!sub?.stripeCustomerId) throw new Error('No billing account yet')
    const stripe = client()
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${appUrl()}/profile`,
    })
    return { url: session.url }
  },
})

/**
 * Cancel a user's Stripe subscription immediately — used by account deletion so
 * billing can't outlive the account. Best-effort: no-ops without a Stripe sub,
 * and an "already canceled / not found" (or any Stripe) error is reported but
 * never blocks the delete (the data purge still proceeds).
 */
export const cancelSubscriptionForUser = internalAction({
  args: { userId: v.id('users') },
  handler: async (ctx, args): Promise<void> => {
    const sub = await ctx.runQuery(internal.subscriptions.forUser, {
      userId: args.userId,
    })
    const subscriptionId = sub?.stripeSubscriptionId
    if (!subscriptionId) return
    try {
      await client().subscriptions.cancel(subscriptionId)
    } catch (err) {
      await captureServerException(err, {
        context: { source: 'delete_account_stripe_cancel', userId: args.userId },
      })
    }
  },
})

function mapStatus(
  s: Stripe.Subscription.Status,
  deleted: boolean,
): 'active' | 'past_due' | 'canceled' | 'incomplete' {
  if (deleted) return 'canceled'
  switch (s) {
    case 'active':
    case 'trialing':
    case 'paused': // paused billing is not a cancellation — keep access
      return 'active'
    case 'past_due':
      return 'past_due' // actively retrying — gets the grace window
    case 'unpaid':
      return 'canceled' // dunning exhausted — end access
    case 'incomplete':
      return 'incomplete'
    default:
      return 'canceled'
  }
}

/**
 * Verify + apply a Stripe webhook event. Internal — invoked by the webhook
 * httpAction (which can't import the SDK in the default runtime).
 */
export const processWebhookEvent = internalAction({
  args: { payload: v.string(), signature: v.string() },
  handler: async (ctx, args): Promise<{ ok: boolean }> => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET
    if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set')
    const stripe = client()

    let event: Stripe.Event
    try {
      event = stripe.webhooks.constructEvent(args.payload, args.signature, secret)
    } catch (err) {
      throw new Error(
        `Invalid Stripe signature: ${err instanceof Error ? err.message : 'unknown'}`,
        { cause: err },
      )
    }

    const eventCreatedAt = event.created * 1000

    if (event.type === 'checkout.session.completed') {
      const s = event.data.object as Stripe.Checkout.Session
      const userId = s.metadata?.userId
      const plan = s.metadata?.plan
      const customerId = idOf(s.customer)
      const subscriptionId = idOf(s.subscription)
      if (userId && (plan === 'monthly' || plan === 'annual') && customerId && subscriptionId) {
        await ctx.runMutation(internal.subscriptions.activateFromStripe, {
          userId: userId as Id<'users'>,
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
          plan,
          eventCreatedAt,
        })
        // The conversion — reliable server truth, keyed to the Clerk person.
        const clerkUserId = s.metadata?.clerkUserId
        if (clerkUserId) {
          const variantCents = s.metadata?.priceVariant
          await captureServer({
            distinctId: clerkUserId,
            event: 'subscription_started',
            properties: {
              plan,
              amount_total: s.amount_total,
              currency: s.currency,
              ...(variantCents ? { price_variant: Number(variantCents) } : {}),
            },
          })
        }
      } else {
        console.warn('checkout.session.completed missing required fields', {
          sessionId: s.id,
          hasUserId: Boolean(userId),
          plan,
          hasCustomer: Boolean(customerId),
          hasSubscription: Boolean(subscriptionId),
        })
      }
    } else if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const sub = event.data.object as Stripe.Subscription
      const customerId = idOf(sub.customer)
      if (customerId) {
        // current_period_end moved to the subscription item in recent API
        // versions; read it defensively and fall back to undefined.
        const periodEndSec = (
          sub.items?.data?.[0] as { current_period_end?: number } | undefined
        )?.current_period_end
        await ctx.runMutation(internal.subscriptions.updateFromStripe, {
          stripeCustomerId: customerId,
          status: mapStatus(sub.status, event.type === 'customer.subscription.deleted'),
          currentPeriodEnd: periodEndSec ? periodEndSec * 1000 : undefined,
          eventCreatedAt,
        })
        // Churn — only the terminal cancellation, not every status nudge.
        const clerkUserId = sub.metadata?.clerkUserId
        if (event.type === 'customer.subscription.deleted' && clerkUserId) {
          await captureServer({
            distinctId: clerkUserId,
            event: 'subscription_cancelled',
            properties: { plan: sub.metadata?.plan },
          })
        }
      }
    } else if (event.type === 'invoice.payment_failed') {
      const inv = event.data.object as Stripe.Invoice
      const customerId = idOf(inv.customer)
      if (customerId) {
        await ctx.runMutation(internal.subscriptions.updateFromStripe, {
          stripeCustomerId: customerId,
          status: 'past_due',
          eventCreatedAt,
        })
        // The invoice doesn't carry our metadata; resolve the Clerk id from the
        // subscription so the event attaches to the right person.
        const subId = idOf(
          (inv as { subscription?: string | { id: string } | null }).subscription,
        )
        if (subId) {
          try {
            const sub = await stripe.subscriptions.retrieve(subId)
            const clerkUserId = sub.metadata?.clerkUserId
            if (clerkUserId) {
              await captureServer({
                distinctId: clerkUserId,
                event: 'payment_failed',
                properties: {
                  plan: sub.metadata?.plan,
                  amount_due: inv.amount_due,
                  currency: inv.currency,
                },
              })
            }
          } catch (err) {
            console.error('[analytics] could not resolve subscription for payment_failed', err)
          }
        }
      }
    }

    return { ok: true }
  },
})
