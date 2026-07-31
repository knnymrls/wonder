'use client'

import { useState, useSyncExternalStore } from 'react'
import { useMutation } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { Toggle } from '@/components/controls'
import {
  pushSupported,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/lib/push-client'

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''

/**
 * Delivery-section row for Web Push. Hidden when the browser can't do push or
 * VAPID isn't configured (dormant), so it only appears where it actually works.
 * Toggling on requests permission + subscribes via the browser and stores the
 * subscription; off unsubscribes this device.
 */
export function PushToggle({ defaultOn }: { defaultOn: boolean }) {
  // Client-only capability check (server snapshot false → no hydration mismatch).
  const supported = useSyncExternalStore(
    () => () => {},
    () => pushSupported(),
    () => false,
  )
  const save = useMutation(api.pushSubscriptions.save)
  const remove = useMutation(api.pushSubscriptions.remove)
  const [on, setOn] = useState(defaultOn)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!supported || !VAPID) return null

  async function toggle(next: boolean) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      if (next) {
        const keys = await subscribeToPush(VAPID)
        if (!keys) {
          setError('Allow notifications in your browser to turn this on.')
          setOn(false)
          return
        }
        await save(keys)
        setOn(true)
      } else {
        const endpoint = await unsubscribeFromPush()
        if (endpoint) await remove({ endpoint })
        setOn(false)
      }
    } catch {
      setError('Could not update push notifications.')
      setOn(defaultOn)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="row">
      <div className="row-main">
        <p className="body" style={{ margin: 0, fontWeight: 550 }}>
          Push notifications
        </p>
        <p className="meta">{error ?? 'A tap-through alert on this device'}</p>
      </div>
      <Toggle defaultOn={on} onChange={toggle} />
    </div>
  )
}
