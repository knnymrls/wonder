'use client'

import { useEffect } from 'react'
import { useConvexAuth, useMutation } from 'convex/react'
import { useUser } from '@clerk/nextjs'
import { api } from '@/convex/_generated/api'
import { getAnonymousId } from '@/lib/anonymous-id'

/**
 * Once Convex confirms the Clerk session, upsert the user row + default profile,
 * passing email/phone from the Clerk client (the default JWT omits those claims).
 * Renders nothing. Mounted inside the authenticated app shell.
 */
export function StoreUser() {
  const { isAuthenticated } = useConvexAuth()
  const { user } = useUser()
  const store = useMutation(api.users.store)

  // Stable primitives so the effect only fires when the values change, not on
  // every Clerk re-render (which would spam the mutation).
  const email = user?.primaryEmailAddress?.emailAddress
  const phone = user?.primaryPhoneNumber?.phoneNumber
  // Detected browser zone — powers timezone-aware daily delivery. Captured here
  // (no UI needed) and re-sent if the user travels / changes machine.
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone

  useEffect(() => {
    if (!isAuthenticated) return
    // Pass the device's anonymous id so the same mutation that creates the user
    // claims the preview they generated before signing up (re-owns the wonder +
    // seeds interests). '' (storage unavailable) is omitted. The claim is
    // idempotent, so the StrictMode double-mount is safe.
    const anonymousId = getAnonymousId()
    store({ email, phone, timezone, ...(anonymousId ? { anonymousId } : {}) }).catch(
      (err) => {
        console.error('[StoreUser] failed to store user', err)
      },
    )
  }, [isAuthenticated, email, phone, timezone, store])

  return null
}
