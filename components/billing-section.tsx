'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAction, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { track } from '@/lib/analytics'
import { useEntitlement } from './use-entitlement'

/**
 * Profile "Subscription" section: shows the user's billing status and the right
 * action — Manage (Stripe billing portal) for paying users, or Subscribe
 * (/paywall) for trial / expired / canceled users.
 */
export function BillingSection() {
  const sub = useQuery(api.subscriptions.current)
  const entitlement = useEntitlement()
  const portal = useAction(api.stripe.createPortalSession)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (sub === undefined || entitlement === undefined) return null

  const status = sub?.status
  const showManage = status === 'active' || status === 'past_due'

  let label: string
  let detail: string
  if (status === 'active') {
    label = 'Subscribed'
    detail = sub?.plan === 'annual' ? 'Annual · $59/yr' : 'Monthly · $6.99/mo'
  } else if (status === 'past_due') {
    label = 'Payment failed'
    detail = 'Update your card to keep access'
  } else if (status === 'canceled') {
    label = 'Subscription canceled'
    detail = 'Resubscribe anytime'
  } else if (entitlement.state === 'expired') {
    label = 'Trial ended'
    detail = 'Subscribe to keep going'
  } else {
    label = 'Free trial'
    detail = `${entitlement.daysLeft} day${entitlement.daysLeft === 1 ? '' : 's'} left`
  }

  async function manage() {
    if (pending) return
    setPending(true)
    setError(null)
    track('manage_billing_opened')
    try {
      const { url } = await portal()
      window.location.href = url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open billing')
      setPending(false)
    }
  }

  // Neutral tap-to-act pill (Manage) — safe on <button> because its text is ink,
  // which is what the `button { color: inherit }` reset resolves to anyway.
  const managePill =
    'inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-[var(--fill-warm)] px-4 text-sm font-medium text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]'
  // Premium "subscribe" pill — dark, the same conversion moment as the paywall
  // CTA. Its white label comes from the unlayered .pw-cta class (Tailwind
  // text-white on an <a> would be clobbered by the a { color: inherit } reset).
  const subscribePill =
    'pw-cta pw-cta--sm inline-flex h-9 shrink-0 items-center justify-center rounded-full px-5 transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]'

  return (
    <section className="flex flex-col gap-2 rounded-3xl bg-white p-5">
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink/40">
        Subscription
      </p>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-ink">{label}</p>
          <p className="text-[13px] text-ink/55">{detail}</p>
        </div>
        {showManage ? (
          <button type="button" className={managePill} onClick={manage} disabled={pending}>
            {pending ? '…' : 'Manage'}
          </button>
        ) : (
          <Link href="/paywall" className={subscribePill}>
            Subscribe
          </Link>
        )}
      </div>
      {error ? <p className="text-[13px] text-ink/55">{error}</p> : null}
    </section>
  )
}
