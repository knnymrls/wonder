'use client'

import { useState } from 'react'
import { Toggle } from '@/components/controls'
import type { CuriosityMode, DepthPreference } from '@/features/profile/types'
import type { OnboardingStepProps } from '../types'

/**
 * Step 2 — "Set your daily rhythm".
 *
 * The scalar write-path: depth, curiosity, and the daily delivery settings, saved
 * through `applyOnboarding` (last-write-wins). Styled to match step 1 and the rest
 * of the app — coral chip selections, clean setting rows, and the shared sticky CTA
 * (instead of the old segmented controls + plain button).
 */
const DEPTH: { value: DepthPreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'deep', label: 'Deep' },
]
const CURIOSITY: { value: CuriosityMode; label: string }[] = [
  { value: 'comfort_zone', label: 'Comfort zone' },
  { value: 'adjacent', label: 'Adjacent' },
  { value: 'wild', label: 'Wild' },
]

export function RhythmStep({ ctx }: OnboardingStepProps) {
  const [depth, setDepth] = useState<DepthPreference>(ctx.draft.depthPreference ?? 'balanced')
  const [curiosity, setCuriosity] = useState<CuriosityMode>(ctx.draft.curiosityMode ?? 'adjacent')
  const [deliveryTime, setDeliveryTime] = useState(ctx.draft.deliveryTime ?? '07:00')
  const [emailEnabled, setEmailEnabled] = useState(ctx.draft.emailEnabled ?? true)

  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="stack" style={{ gap: 8 }}>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-plum sm:text-[32px]">
          Set your daily rhythm
        </h1>
        <p className="text-[1.02rem] leading-snug text-ink/60">
          How deep should we go, and when should it land?
        </p>
      </div>

      {/* Depth — same coral chip selection as step 1. */}
      <div className="stack" style={{ gap: 12 }}>
        <p className="section-label">Depth</p>
        <div className="chip-row">
          {DEPTH.map((o) => (
            <button
              key={o.value}
              type="button"
              className="topic-chip"
              data-selected={depth === o.value ? 'true' : undefined}
              aria-pressed={depth === o.value}
              onClick={() => setDepth(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Curiosity. */}
      <div className="stack" style={{ gap: 12 }}>
        <p className="section-label">Curiosity</p>
        <div className="chip-row">
          {CURIOSITY.map((o) => (
            <button
              key={o.value}
              type="button"
              className="topic-chip"
              data-selected={curiosity === o.value ? 'true' : undefined}
              aria-pressed={curiosity === o.value}
              onClick={() => setCuriosity(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="meta">How far Wonder wanders from what you already know.</p>
      </div>

      {/* Delivery — app-standard setting rows (toggle + time). */}
      <div className="stack" style={{ gap: 0 }}>
        <p className="section-label" style={{ marginBottom: 8 }}>
          Delivery
        </p>
        <div className="row">
          <div className="row-main">
            <p className="body" style={{ margin: 0, fontWeight: 550 }}>
              Email
            </p>
            <p className="meta">Your article each morning</p>
          </div>
          <Toggle defaultOn={emailEnabled} onChange={setEmailEnabled} />
        </div>
        <div className="row">
          <div className="row-main">
            <p className="body" style={{ margin: 0, fontWeight: 550 }}>
              Delivery time
            </p>
            <p className="meta">When your article arrives, local time</p>
          </div>
          <input
            type="time"
            className="time-input"
            value={deliveryTime}
            aria-label="Delivery time"
            onChange={(e) => {
              if (e.target.value) setDeliveryTime(e.target.value)
            }}
          />
        </div>
      </div>

      {/* Same sticky CTA as step 1 / the paywall. */}
      <div className="sticky bottom-0 z-10 bg-cream pb-3 pt-4">
        <button
          type="button"
          className="pw-cta min-h-[52px] w-full rounded-full"
          onClick={() =>
            ctx.next({
              depthPreference: depth,
              curiosityMode: curiosity,
              deliveryTime,
              emailEnabled,
            })
          }
        >
          {ctx.isLast ? 'Finish →' : 'Continue →'}
        </button>
      </div>
    </div>
  )
}
