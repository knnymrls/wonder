import type { ComponentType } from 'react'
import type { CuriosityMode, DepthPreference } from '@/features/profile/types'

/**
 * The writable slice of a learning profile that onboarding can collect. Every
 * field is optional — a step contributes only the parts it asks about. This is
 * the exact shape `convex/profiles.ts:applyOnboarding` accepts; lists are
 * MERGED into the profile (never clobbered), scalars are last-write-wins.
 */
export type ProfileDraft = {
  interests?: string[]
  avoidTopics?: string[]
  depthPreference?: DepthPreference
  curiosityMode?: CuriosityMode
  deliveryTime?: string
  emailEnabled?: boolean
  smsEnabled?: boolean
}

/**
 * What every step component receives. The state machine (`flow.tsx`) owns
 * navigation, persistence, and analytics; a step just renders its screen and
 * calls `next()` when the user is ready. A step renders its OWN primary CTA so
 * different interaction models (single-tap chip, dial, multi-field form) each
 * decide when/how to advance.
 */
export type StepContext = {
  /**
   * Answers so far, pre-seeded from the existing profile (including any
   * interests the seam seeded from the preview). Use it for initial values so
   * the user sees — and adds to — what's already there.
   */
  draft: ProfileDraft
  /**
   * Advance to the next step. Pass this step's answers to persist them (merged
   * into the profile); omit `patch` for a pure-UI step that collects nothing.
   */
  next: (patch?: ProfileDraft) => void
  /** Go back one step, or `null` on the first step. */
  back: (() => void) | null
  /** Abandon onboarding and go to /home. Never writes — preserves seeded data. */
  skip: () => void
  /** 0-based position of this step in the flow. */
  index: number
  /** Total number of steps. */
  total: number
  /** True when this is the final step (its `next()` finishes onboarding). */
  isLast: boolean
}

export type OnboardingStepProps = { ctx: StepContext }

/**
 * One step in the flow. `id` is the stable analytics key (kebab-case, keep it
 * stable across edits — it lands in `onboarding_step.step`). `Component` is the
 * screen. Steps are registered, ordered, and reordered in ONE place:
 * `registry.tsx`.
 */
export type OnboardingStep = {
  id: string
  Component: ComponentType<OnboardingStepProps>
  /**
   * When true, the flow hides Skip on this step — the user must complete it (the
   * step's own CTA still decides when "complete" is, e.g. the interests step
   * enforces a minimum). Personalization quality depends on capturing interests,
   * so the first step is required; later steps stay skippable.
   */
  required?: boolean
}
