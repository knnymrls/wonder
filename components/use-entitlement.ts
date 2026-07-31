'use client'

import { useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { entitlementFromSub, type Entitlement } from '@/lib/entitlement'

/** The acting user's entitlement, or undefined while loading. */
export function useEntitlement(): Entitlement | undefined {
  const sub = useQuery(api.subscriptions.current)
  // Capture the clock once at mount (lazy initializer keeps render pure). A
  // banner doesn't need to tick; expiry re-evaluates on the next load.
  const [now] = useState(() => Date.now())

  // `undefined` = query loading; `null` = no subscription row yet (store still
  // creating the trial). Treat both as loading so the paywall never flashes
  // before the trial exists. The server still fails closed for gating.
  if (sub === undefined || sub === null) return undefined
  return entitlementFromSub(sub, now)
}
