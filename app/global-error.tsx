'use client'

import { useEffect } from 'react'
import posthog from 'posthog-js'

/**
 * Root error boundary: catches crashes in the root layout itself, which a normal
 * error.tsx can't reach. It replaces the whole document, so it must render its
 * own <html>/<body> and can't rely on global CSS — styles are inlined with the
 * brand tokens. Reports to PostHog Error Tracking, then offers a reload.
 */
export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 24px',
          textAlign: 'center',
          backgroundColor: '#fff7f2',
          color: '#2d2d2d',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          margin: 0,
        }}
      >
        <h1 style={{ fontSize: '24px', fontWeight: 600, letterSpacing: '-0.02em' }}>
          Something went wrong
        </h1>
        <p style={{ marginTop: '12px', maxWidth: '24rem', fontSize: '15px', opacity: 0.7 }}>
          A hiccup on our end interrupted your wonder. Try again — it usually clears
          right up.
        </p>
        <button
          onClick={reset}
          style={{
            marginTop: '32px',
            borderRadius: '9999px',
            border: 'none',
            backgroundColor: '#2d2d2d',
            color: '#fff7f2',
            padding: '12px 24px',
            fontSize: '14px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Try again
        </button>
      </body>
    </html>
  )
}
