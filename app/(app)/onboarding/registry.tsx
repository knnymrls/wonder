import type { OnboardingStep } from './types'
import { InterestsStep } from './_steps/interests-step'
import { RhythmStep } from './_steps/rhythm-step'

/* ============================================================================
 * STEPS GO HERE  ·  the single source of truth for the onboarding flow.
 * ----------------------------------------------------------------------------
 * Add / remove / reorder steps by editing THIS array only — nothing else needs
 * to change. Array order == display order.
 *
 *   1. Write a step component in ./_steps/ that takes { ctx }: OnboardingStepProps
 *      and calls ctx.next(patch?) when the user is ready (see ./types.ts).
 *   2. Add a line below: { id: 'stable-analytics-id', Component: YourStep }.
 *
 * The two steps below are PLACEHOLDER scaffolding so the flow runs end-to-end —
 * expect Kenny to swap them for the real screens. Keep `id`s stable: they land
 * in the `onboarding_step` analytics event.
 * ========================================================================== */
export const ONBOARDING_STEPS: OnboardingStep[] = [
  { id: 'interests', Component: InterestsStep, required: true },
  { id: 'rhythm', Component: RhythmStep },
]
