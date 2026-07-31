'use client'

import { useEffect, useRef } from 'react'
import { useUser } from '@clerk/nextjs'
import { identifyUser, initAnalytics, resetAnalytics } from '@/lib/analytics'

/**
 * Initializes PostHog (once) and keeps the identity in sync with Clerk — identify
 * on sign-in, reset on sign-out — so funnel events tie to a stable person. Renders
 * nothing; mount inside the Clerk provider. No-op if the key isn't set.
 */
export function Analytics() {
  const { isLoaded, isSignedIn, user } = useUser()
  // Only reset() once we've actually identified, so anonymous public pages don't
  // churn the distinct_id on every load.
  const wasIdentified = useRef(false)

  useEffect(() => {
    initAnalytics()
  }, [])

  useEffect(() => {
    if (!isLoaded) return
    if (isSignedIn && user) {
      identifyUser(user.id, { email: user.primaryEmailAddress?.emailAddress })
      wasIdentified.current = true
    } else if (wasIdentified.current) {
      resetAnalytics()
      wasIdentified.current = false
    }
  }, [isLoaded, isSignedIn, user])

  return null
}
