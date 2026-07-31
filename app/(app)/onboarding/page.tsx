'use client'

import { OnboardingFlow } from './flow'
import { ONBOARDING_STEPS } from './registry'

/**
 * /onboarding — the post-signup personalization seed. Lives in the authenticated
 * (app) group, so <StoreUser/> (in the layout) has provisioned the user + an
 * empty learningProfile by the time the flow reads it. Finish or skip → /home.
 *
 * The flow itself is a generic state machine; the actual screens are registered
 * in ./registry.tsx ("STEPS GO HERE").
 */
export default function OnboardingPage() {
  return <OnboardingFlow steps={ONBOARDING_STEPS} />
}
