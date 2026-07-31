'use client'

import { useEffect, useRef, useState } from 'react'
import { useAction, useConvex, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { streakDays, topTopics } from '@/features/articles/stats'
import { track } from '@/lib/analytics'
import { WonderCloud } from '@/components/landing-icons'
import { useEntitlement } from './use-entitlement'

type PlanId = 'monthly' | 'annual'
type MonthlyPrice = { cents: number; display: string; per: string }
const CONTROL: MonthlyPrice = { cents: 699, display: '$6.99', per: '/mo' }

/** What every subscriber gets — kept short, warm, and concrete. */
const BENEFITS = [
  'A new wonder every morning, made just for you.',
  'Unlimited rabbit holes — follow your curiosity as far as it goes.',
  'Your streak and every past wonder, always here to keep.',
] as const

/** A warm, personal one-liner built from the user's own wonders (loss-aversion). */
function recap(count: number, streak: number, topics: string[]) {
  if (count === 0) return 'You’re just getting started — keep a new wonder coming every morning.'
  const bits = [`explored ${count} wonder${count === 1 ? '' : 's'}`]
  if (streak > 1) bits.push(`kept a ${streak}-day streak`)
  if (topics.length) bits.push(`went deep on ${topics.slice(0, 3).join(', ')}`)
  const joined =
    bits.length > 1
      ? `${bits.slice(0, -1).join(', ')}, and ${bits[bits.length - 1]}`
      : bits[0]
  return `You’ve ${joined}. Keep it all — plus a fresh wonder every morning.`
}

export function Paywall({ inline = false }: { inline?: boolean }) {
  const articles = useQuery(api.articles.list) ?? []
  const entitlement = useEntitlement()
  const checkout = useAction(api.stripe.createCheckoutSession)
  const convex = useConvex()

  // Server-authoritative monthly price (the price experiment). Fetched
  // imperatively (not useQuery) ON PURPOSE: useQuery THROWS if the function is
  // missing/erroring, which would blank this — the most important — page. Here a
  // failure is caught and we simply keep the control ($6.99). The price never
  // changes mid-view, so a one-shot read is right.
  const [pricing, setPricing] = useState<MonthlyPrice>(CONTROL)
  const firedRef = useRef(false)
  useEffect(() => {
    let cancelled = false
    const fire = (cents: number) => {
      if (cancelled || firedRef.current) return
      firedRef.current = true
      track('paywall_viewed', { priceVariant: cents })
    }
    convex
      .query(api.pricing.monthly, {})
      .then((p) => {
        if (cancelled) return
        setPricing(p)
        fire(p.cents)
      })
      .catch(() => fire(CONTROL.cents)) // function not deployed / transient — stay on control
    return () => {
      cancelled = true
    }
  }, [convex])

  const [plan, setPlan] = useState<PlanId>('monthly')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Only the monthly price is dynamic; annual stays hardcoded at $59.
  const plans = [
    { id: 'monthly', label: 'Monthly', price: pricing.display, per: '/mo', cadence: 'Billed monthly', note: '' },
    { id: 'annual', label: 'Annual', price: '$59', per: '/yr', cadence: 'Billed yearly', note: '2 months free' },
  ] as const

  // Contract: api.stripe.createCheckoutSession via useAction, arg { plan },
  // full-page redirect to the returned url. Keep the pending guard + error surface.
  async function subscribe() {
    if (pending) return
    setPending(true)
    setError(null)
    track('checkout_started', { plan, priceVariant: pricing.cents })
    try {
      const { url } = await checkout({ plan })
      window.location.href = url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start checkout')
      setPending(false)
    }
  }

  const expired = entitlement?.state === 'expired'
  const count = articles.length
  const streak = streakDays(articles)
  const topics = topTopics(articles, 5)
  const chosen = plans.find((p) => p.id === plan)!

  const content = (
    <div className="flex flex-col gap-5">
      {/* ── Hero: the landing CTA's emotional moment, reused — coral→flame
          gradient + WonderCloud mascot glow behind a warm, white headline. ── */}
      <section className="bg-cta relative flex flex-col items-center gap-3 overflow-hidden rounded-[36px] px-6 pb-11 pt-12 text-center sm:px-12">
        <WonderCloud
          aria-hidden={true}
          className="pointer-events-none absolute left-1/2 top-[52%] w-[92%] -translate-x-1/2 text-coral"
        />
        <div className="relative flex max-w-[420px] flex-col items-center gap-2">
          <h1 className="text-balance text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[32px]">
            {expired ? 'Keep your daily wonders' : 'Never run out of wonders'}
          </h1>
          <p className="text-balance text-base leading-relaxed text-white/80">
            A new wonder every morning, made just for you
            {expired ? ' — pick up right where you left off.' : '.'}
          </p>
        </div>
      </section>

      {/* ── THE MAIN EVENT: plan choice + CTA, right under the hero. The selected
          tile's background fills coral; hover is a subtle fill, not a scale. ── */}
      <section className="flex flex-col gap-4 rounded-3xl bg-white p-5">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-[-0.01em] text-ink">
            Choose your plan
          </h2>
          <p className="text-[13px] text-ink/55">
            Free for 7 days, then it’s yours. Cancel anytime.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {plans.map((p) => {
            const active = plan === p.id
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPlan(p.id)}
                className="pw-plan flex flex-col items-start gap-1.5 rounded-[22px] p-5 text-left"
              >
                <span className="text-[15px] font-medium text-ink">{p.label}</span>
                <span className="flex items-baseline gap-0.5">
                  <span className="text-[26px] font-semibold tracking-[-0.02em] text-plum">
                    {p.price}
                  </span>
                  <span className="text-[13px] font-medium text-ink/50">{p.per}</span>
                </span>
                <span
                  className={`text-[13px] font-medium ${p.note ? 'text-coral' : 'text-ink/55'}`}
                >
                  {p.note || p.cadence}
                </span>
                {/* Explicit affordance — the whole tile is tappable, but a
                    Select/Selected pill makes that obvious. aria-hidden: the
                    button's aria-pressed already conveys state to SRs. */}
                <span
                  aria-hidden={true}
                  className={`mt-1.5 flex h-9 w-full items-center justify-center rounded-full text-[13px] font-semibold ${
                    active ? 'bg-coral text-white' : 'bg-white text-ink'
                  }`}
                >
                  {active ? 'Selected' : 'Select'}
                </span>
              </button>
            )
          })}
        </div>

        {/* Primary CTA — dark pill. White label comes from the unlayered .pw-cta
            class (the a/button color:inherit reset would clobber text-white);
            hover subtly lightens the fill rather than scaling. */}
        <button
          type="button"
          onClick={subscribe}
          disabled={pending}
          className="pw-cta inline-flex h-14 w-full items-center justify-center rounded-full px-6 disabled:opacity-60"
        >
          {pending ? 'Starting checkout…' : `Keep my wonders — ${chosen.price}${chosen.per}`}
        </button>
        <p className="text-center text-[13px] text-ink/55">
          {error ?? 'No card was needed to try Wonder — cancel whenever.'}
        </p>
      </section>

      {/* ── Personal recap, mirrored from their own wonders + warm topic chips. ── */}
      <section className="flex flex-col gap-3 rounded-3xl bg-white p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink/40">
          {count > 0 ? 'What you’d keep' : 'Your wonders'}
        </p>
        <p className="text-[15px] leading-relaxed text-ink/70">{recap(count, streak, topics)}</p>
        {topics.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {topics.map((t) => (
              <span
                key={t}
                className="inline-flex h-8 items-center rounded-full bg-[var(--fill-warm)] px-3.5 text-[13px] font-medium text-ink"
              >
                {t}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {/* ── Value — three short benefit lines on a plain white card. ── */}
      <section className="flex flex-col gap-3.5 rounded-3xl bg-white p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink/40">
          What you get
        </p>
        <ul className="flex flex-col gap-3">
          {BENEFITS.map((line) => (
            <li key={line} className="flex items-start gap-3">
              <span
                aria-hidden={true}
                className="mt-[7px] size-1.5 shrink-0 rounded-full bg-coral"
              />
              <span className="text-[15px] leading-relaxed text-ink/70">{line}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )

  // Inline on /home: home already supplies the cream canvas + max-w-[684px]
  // column, so render bare content. Standalone /paywall: own the full frame.
  if (inline) return content

  return (
    <div className="flex-1 bg-cream">
      <div className="mx-auto w-full max-w-[684px] px-6 pb-28 pt-8">{content}</div>
    </div>
  )
}
