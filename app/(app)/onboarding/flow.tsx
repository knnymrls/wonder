'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { track } from '@/lib/analytics'
import type { OnboardingStep, ProfileDraft, StepContext } from './types'

const HOME = '/home'

/**
 * The onboarding state machine. Generic over whatever steps `registry.tsx`
 * passes in — it owns step navigation, per-step persistence, analytics, and the
 * final redirect, but knows nothing about any specific screen.
 *
 * Contract honored here:
 *  - Writes to `learningProfiles` via `profiles.applyOnboarding` (MERGES
 *    interests, never clobbering a seam-seeded value).
 *  - Skippable from any step → /home, and finishing → /home.
 *  - Idempotent + re-enterable: persistence is a merge, and each step saves only
 *    its own slice, so re-running never duplicates or errors.
 *  - Fires onboarding_started / onboarding_step / onboarding_completed /
 *    onboarding_skipped on the existing PostHog taxonomy.
 */
export function OnboardingFlow({ steps }: { steps: OnboardingStep[] }) {
  const router = useRouter()
  // The profile is created by <StoreUser/> (in the (app) layout) on first auth;
  // `null` = not provisioned yet, `undefined` = query still loading.
  const profile = useQuery(api.profiles.get)
  const apply = useMutation(api.profiles.applyOnboarding)

  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState<ProfileDraft>({})

  const ready = !!profile
  const total = steps.length
  const isLast = index === total - 1

  // Seed the draft from the profile once it lands, so steps show (and add to)
  // any interests the seam already seeded. Render-time sync (no effect needed).
  const [seededFor, setSeededFor] = useState<string | null>(null)
  if (profile && seededFor !== profile._id) {
    setSeededFor(profile._id)
    setDraft({
      interests: profile.interests,
      avoidTopics: profile.avoidTopics,
      depthPreference: profile.depthPreference,
      curiosityMode: profile.curiosityMode,
      deliveryTime: profile.deliveryTime,
      emailEnabled: profile.emailEnabled,
      smsEnabled: profile.smsEnabled,
    })
  }

  // Nothing configured → don't strand the user on a blank screen.
  useEffect(() => {
    if (total === 0) router.replace(HOME)
  }, [total, router])

  // onboarding_started — once, when the flow first becomes interactive.
  const startedRef = useRef(false)
  useEffect(() => {
    if (!ready || total === 0 || startedRef.current) return
    startedRef.current = true
    track('onboarding_started', { steps: total })
  }, [ready, total])

  // onboarding_step — once per step reached (guarded so StrictMode / re-renders
  // don't double-count the same index).
  const lastStepTracked = useRef(-1)
  useEffect(() => {
    if (!ready || total === 0 || lastStepTracked.current === index) return
    lastStepTracked.current = index
    track('onboarding_step', { step: steps[index].id, index, total })
  }, [ready, index, total, steps])

  function persist(patch: ProfileDraft) {
    // Fire-and-forget while advancing — Convex commits durably and /home reads
    // the profile reactively, so a slow write never blocks the user.
    apply(patch).catch((err) => console.error('[onboarding] save failed', err))
  }

  async function next(patch?: ProfileDraft) {
    const hasPatch = patch && Object.keys(patch).length > 0
    if (hasPatch) setDraft((d) => ({ ...d, ...patch }))

    if (isLast) {
      // Await the final write so the user lands on a populated /home.
      if (hasPatch) {
        try {
          await apply(patch)
        } catch (err) {
          console.error('[onboarding] final save failed', err)
        }
      }
      track('onboarding_completed', { steps: total })
      router.replace(HOME)
      return
    }

    if (hasPatch) persist(patch)
    setIndex((i) => i + 1)
  }

  function skip() {
    if (steps[index]?.required) return // required step — no skip affordance
    track('onboarding_skipped', { step: steps[index]?.id, index })
    router.replace(HOME)
  }

  const back = index > 0 ? () => setIndex((i) => i - 1) : null

  if (total === 0) return null

  const Step = ready ? steps[index].Component : null
  const ctx: StepContext = { draft, next, back, skip, index, total, isLast }

  return (
    <div
      className="app-page stack"
      style={{ gap: 28, maxWidth: 560, minHeight: '70vh' }}
    >
      <Chrome
        index={index}
        total={total}
        ready={ready}
        required={!!steps[index]?.required}
        onSkip={skip}
        onBack={back}
      />

      {Step ? (
        <Step ctx={ctx} />
      ) : (
        <div className="card stack" style={{ gap: 6 }}>
          <p className="body" style={{ margin: 0, fontWeight: 550 }}>
            Setting up your space…
          </p>
          <p className="meta">This only takes a second.</p>
        </div>
      )}
    </div>
  )
}

/** Shared chrome: a back affordance, a thin step progress bar, and skip. */
function Chrome({
  index,
  total,
  ready,
  required,
  onBack,
  onSkip,
}: {
  index: number
  total: number
  ready: boolean
  required: boolean
  onBack: (() => void) | null
  onSkip: () => void
}) {
  return (
    <header
      className="stack"
      style={{ gap: 14, paddingTop: 4 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {onBack ? (
          <button
            type="button"
            className="meta"
            onClick={onBack}
            style={{ padding: 0, background: 'none' }}
          >
            ‹ Back
          </button>
        ) : (
          <span className="meta">
            Step {index + 1} of {total}
          </span>
        )}
        {required ? (
          <span aria-hidden="true" />
        ) : (
          <button
            type="button"
            className="meta"
            onClick={onSkip}
            style={{ padding: 0, background: 'none', fontWeight: 550 }}
          >
            Skip
          </button>
        )}
      </div>

      {/* Solid-fill segmented progress — no shadow, borders match the track. */}
      <div style={{ display: 'flex', gap: 6 }} aria-hidden="true">
        {Array.from({ length: total }).map((_, i) => (
          <span
            key={i}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 999,
              background: ready && i <= index ? 'var(--ink)' : 'var(--line-2)',
              transition: 'background 0.2s ease',
            }}
          />
        ))}
      </div>
    </header>
  )
}
