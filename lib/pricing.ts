/**
 * Monthly price experiment — pure, deterministic, server-authoritative.
 * Shared by the Convex action (Stripe Price-ID resolution), the Convex query
 * (display string), and analytics. No Convex/browser imports — mirrors
 * `lib/entitlement.ts` so both server and client can import it.
 *
 * Three MONTHLY variants: $4.99, $6.99 (control), $9.99. Annual is untouched.
 * Assignment is sticky + deterministic on the Convex user `_id` (FNV-1a hash):
 * same user → same variant, forever. No randomness, no stored field, no
 * schema migration — the variant is recomputed on read every time.
 */
export type PriceVariant = 'v499' | 'v699' | 'v999'

export const PRICE_VARIANTS: Record<
  PriceVariant,
  {
    cents: number // 499 | 699 | 999 — this is the PostHog `priceVariant` value
    display: string // '$4.99' | '$6.99' | '$9.99'
    per: '/mo'
    envKey: string // 'STRIPE_PRICE_MONTHLY_499' | '_699' | '_999'
  }
> = {
  v499: { cents: 499, display: '$4.99', per: '/mo', envKey: 'STRIPE_PRICE_MONTHLY_499' },
  v699: { cents: 699, display: '$6.99', per: '/mo', envKey: 'STRIPE_PRICE_MONTHLY_699' },
  v999: { cents: 999, display: '$9.99', per: '/mo', envKey: 'STRIPE_PRICE_MONTHLY_999' },
}

// v699 ($6.99) is the control and the default fallback everywhere.
const ORDER: PriceVariant[] = ['v499', 'v699', 'v999']

/** FNV-1a 32-bit hash of the Convex user `_id` string. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) // 16777619, stays 32-bit via imul
  }
  return h >>> 0
}

/** Sticky, deterministic 3-way bucket. Same user `_id` → same variant, forever. */
export function priceVariant(userId: string): PriceVariant {
  return ORDER[fnv1a(userId) % 3]
}
