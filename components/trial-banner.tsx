'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEntitlement } from './use-entitlement'

/**
 * Persistent trial / billing nudge. Reuses the preview conversion pill (`.wa-pill`,
 * see components/preview-cta-pill.tsx) — the same dark pill with an orange action
 * the user already saw on their preview — fixed near the bottom of the viewport.
 * Hidden for paid + while loading, and on /paywall itself (the page already IS the
 * subscribe CTA — no need for a second one).
 */
export function TrialBanner() {
  const ent = useEntitlement()
  const pathname = usePathname()
  // Hidden on /paywall (the page already IS the subscribe CTA) and during
  // /onboarding (a subscribe nudge is premature mid-setup, and it would collide
  // with the step's own bottom CTA).
  if (pathname?.startsWith('/paywall') || pathname?.startsWith('/onboarding')) return null
  if (!ent || ent.state === 'active') return null

  const { text, cta, href } =
    ent.state === 'past_due'
      ? {
          text: 'Payment failed — update your card to keep Wonder',
          cta: 'Update card',
          href: '/profile',
        }
      : ent.state === 'expired'
        ? { text: 'Your free trial has ended', cta: 'Subscribe', href: '/paywall' }
        : {
            text: `${ent.daysLeft} day${ent.daysLeft === 1 ? '' : 's'} left in your free trial`,
            cta: 'Subscribe',
            href: '/paywall',
          }

  return (
    <div className="wa-pill-wrap">
      <div className="wa-pill">
        <span className="wa-pill-text">{text}</span>
        <Link className="wa-pill-btn" href={href}>
          {cta}
        </Link>
      </div>
    </div>
  )
}
