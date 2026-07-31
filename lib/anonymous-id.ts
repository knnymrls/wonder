'use client'

/**
 * The stable per-device id that ties an anonymous preview to the account the
 * visitor later creates. Written on first landing visit (when `generatePreview`
 * runs) and read again at account-creation time, so the Seam can find the
 * preview session and re-own the wonder into the new account.
 *
 * Contract (see docs/prd-signup-completion.md §4): localStorage key
 * `wonder_anon_id`, a stable UUID. The Account-Gate flow must NOT clear it
 * across the Clerk redirect round-trip.
 */
const STORAGE_KEY = 'wonder_anon_id'

/** A UUID, preferring the native generator and degrading where it's absent. */
function uuid(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined
  if (c?.randomUUID) return c.randomUUID()
  // Fallback: RFC-4122-ish v4 from getRandomValues (older Safari lacks randomUUID).
  if (c?.getRandomValues) {
    const b = c.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0'))
    return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`
  }
  return `anon-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
}

/**
 * Read-or-create the device's anonymous id. Client-only and SSR-safe: returns
 * `''` when `localStorage` is unavailable (server render, privacy mode) so
 * callers can treat an empty string as "no stable id" without try/catch.
 */
export function getAnonymousId(): string {
  if (typeof window === 'undefined') return ''
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY)
    if (existing) return existing
    const id = uuid()
    window.localStorage.setItem(STORAGE_KEY, id)
    return id
  } catch {
    // localStorage can throw (Safari private mode, disabled storage). Degrade to
    // "no stable id" rather than breaking preview generation or sign-up.
    return ''
  }
}
