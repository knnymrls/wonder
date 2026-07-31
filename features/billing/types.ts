export type SubscriptionStatus = 'free' | 'trialing' | 'active' | 'past_due' | 'canceled'

export type BillingAccount = {
  userId: string
  subscriptionStatus: SubscriptionStatus
  stripeCustomerId?: string
  stripeSubscriptionId?: string
}
