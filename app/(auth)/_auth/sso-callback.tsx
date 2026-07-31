'use client'

import { AuthenticateWithRedirectCallback } from '@clerk/nextjs'

/**
 * Lands the Google OAuth round-trip. Clerk reads the callback params, finishes
 * the sign-up *or* sign-in, then routes by outcome: a brand-new account goes to
 * onboarding, a returning user straight to their home. Renders only a quiet
 * "finishing up" state — it's on screen for a blink.
 *
 * Mounted from the catch-all auth pages when the path is `…/sso-callback`, so it
 * never needs its own route segment (which the optional catch-all would swallow).
 */
export function SsoCallback() {
  return (
    <div className="mx-auto flex min-h-[70dvh] w-full max-w-[400px] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-[0.95rem] text-[var(--wa-muted)]">Finishing up…</p>
      <AuthenticateWithRedirectCallback
        signUpFallbackRedirectUrl="/onboarding"
        signInFallbackRedirectUrl="/home"
      />
    </div>
  )
}
