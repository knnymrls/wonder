'use client'

import { useEffect } from 'react'
import posthog from 'posthog-js'

/**
 * Route-segment error boundary. React swallows render crashes into the nearest
 * boundary, so they never reach PostHog's `capture_exceptions` (window.onerror)
 * — we report them explicitly here, then show a calm branded fallback instead of
 * a white screen. Rendered inside the root layout, so brand styles apply.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    posthog.captureException(error)
  }, [error])

  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center bg-cream px-6 text-center text-ink">
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-3 max-w-sm text-[15px] opacity-70">
        A hiccup on our end interrupted your wonder. Try again — it usually clears
        right up.
      </p>
      <button
        onClick={reset}
        className="mt-8 rounded-full bg-ink px-6 py-3 text-sm font-medium text-cream transition-opacity hover:opacity-90"
      >
        Try again
      </button>
    </main>
  )
}
