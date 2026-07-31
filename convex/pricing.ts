import { query } from './_generated/server'
import { getCurrentUser } from './model/users'
import { PRICE_VARIANTS, priceVariant } from '../lib/pricing'

/**
 * The acting user's sticky monthly price variant. Server-authoritative so the
 * paywall display + the Stripe Price ID always agree — the client NEVER
 * computes the variant, it reads `cents`/`display` from here. Falls back to the
 * control ($6.99) when there's no signed-in user yet (loading / pre-store).
 *
 * The variant is recomputed from `_id` on every call — no persistence, no
 * schema field, no migration.
 */
export const monthly = query({
  args: {},
  handler: async (ctx): Promise<{ cents: number; display: string; per: string }> => {
    const user = await getCurrentUser(ctx)
    const variant = user ? priceVariant(user._id) : 'v699'
    const meta = PRICE_VARIANTS[variant]
    // Only ever DISPLAY a price we can actually CHARGE. Checkout uses the
    // variant's Stripe price env, falling back to the control when it's unset
    // (convex/stripe.ts → monthlyPriceId). Mirror that here so the shown price
    // always equals the charged price: until the 3 variant prices are configured
    // in Stripe, everyone sees the control ($6.99) — no show-$4.99/charge-$6.99
    // mismatch. Once STRIPE_PRICE_MONTHLY_* are set, the experiment activates.
    const effective = process.env[meta.envKey] ? meta : PRICE_VARIANTS.v699
    return { cents: effective.cents, display: effective.display, per: effective.per }
  },
})
