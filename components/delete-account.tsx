'use client'

import { useState } from 'react'
import { useUser } from '@clerk/nextjs'
import { useAction } from 'convex/react'
import { api } from '@/convex/_generated/api'

/**
 * Self-service account deletion, shown in the profile's Account card. Two-step:
 * a quiet "Delete account" link that expands into an explicit confirm. On
 * confirm it wipes Convex data + cancels billing (the `deleteAccount` action),
 * then deletes the Clerk identity client-side (Clerk owns the session) and sends
 * the now-signed-out user home.
 */
export function DeleteAccount() {
  const { user } = useUser()
  const deleteAccount = useAction(api.users.deleteAccount)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await deleteAccount()
      await user?.delete()
      window.location.href = '/'
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your account')
      setPending(false)
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="w-full text-left text-[15px] font-medium text-red-600/80 transition-colors hover:text-red-600"
      >
        Delete account
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-ink/70">
        This permanently deletes your account, articles, and preferences, and cancels
        any subscription. This can’t be undone.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="inline-flex h-9 items-center justify-center rounded-full bg-red-600 px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? 'Deleting…' : 'Yes, delete everything'}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className="inline-flex h-9 items-center justify-center rounded-full bg-[var(--fill-warm)] px-4 text-sm font-medium text-ink disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
      {error ? <p className="text-[13px] text-red-600/80">{error}</p> : null}
    </div>
  )
}
