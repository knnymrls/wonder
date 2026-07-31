/**
 * Trial / subscription entitlement — pure logic shared by the client (UI) and
 * Convex functions (gating). No Convex or browser imports so both can use it.
 *
 * Model (monetization doc): 7-day no-card trial → day-7 paywall → paid.
 * Trial gets a capped rabbit-hole quota; paid gets the full quota.
 */

export const TRIAL_DAYS = 7
export const TRIAL_RABBIT_HOLE_QUOTA = 5
export const PAID_RABBIT_HOLE_QUOTA = 20

const DAY_MS = 24 * 60 * 60 * 1000

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'incomplete'

export type SubscriptionLike = {
  status: SubscriptionStatus
  trialEndsAt?: number
} | null

export type Entitlement = {
  // `past_due` = a paying subscriber whose renewal failed; keep access during
  // Stripe's dunning/retry window so a transient card decline doesn't churn them.
  // Stripe cancels the sub once retries are exhausted → we then go 'expired'.
  state: 'trial' | 'active' | 'past_due' | 'expired'
  rabbitHoleQuota: number
  trialEndsAt?: number
  /** Whole days remaining in the trial (>= 1 while active). */
  daysLeft?: number
}

/** Derive the current entitlement. `now` is passed in so this stays pure/deterministic. */
export function entitlementFromSub(sub: SubscriptionLike, now: number): Entitlement {
  if (sub?.status === 'active') {
    return { state: 'active', rabbitHoleQuota: PAID_RABBIT_HOLE_QUOTA }
  }
  if (sub?.status === 'past_due') {
    // Grace: still entitled while Stripe retries the payment.
    return { state: 'past_due', rabbitHoleQuota: PAID_RABBIT_HOLE_QUOTA }
  }
  if (sub?.status === 'trialing' && sub.trialEndsAt && sub.trialEndsAt > now) {
    return {
      state: 'trial',
      rabbitHoleQuota: TRIAL_RABBIT_HOLE_QUOTA,
      trialEndsAt: sub.trialEndsAt,
      daysLeft: Math.max(1, Math.ceil((sub.trialEndsAt - now) / DAY_MS)),
    }
  }
  return { state: 'expired', rabbitHoleQuota: 0 }
}
