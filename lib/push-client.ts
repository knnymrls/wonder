// Client-side Web Push helpers: register the service worker, subscribe/unsubscribe
// via the browser PushManager, and shape the subscription for convex/pushSubscriptions.
// All browser-only — call from 'use client' components.

/** True when the browser can do Web Push in a secure context. */
export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** VAPID public key → Uint8Array for applicationServerKey. */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(normalized)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** A subscription's keys as base64url strings for storage. */
export type SubscriptionKeys = { endpoint: string; p256dh: string; auth: string }

function toBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return ''
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function serialize(sub: PushSubscription): SubscriptionKeys {
  return {
    endpoint: sub.endpoint,
    p256dh: toBase64Url(sub.getKey('p256dh')),
    auth: toBase64Url(sub.getKey('auth')),
  }
}

async function ready(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}

/**
 * Request permission, register the SW, and subscribe. Returns the subscription
 * keys to persist, or null if permission was denied / it's unsupported.
 */
export async function subscribeToPush(
  vapidPublicKey: string,
): Promise<SubscriptionKeys | null> {
  if (!pushSupported() || !vapidPublicKey) return null
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return null

  const reg = await ready()
  const existing = await reg.pushManager.getSubscription()
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      // Cast: applicationServerKey wants BufferSource; the lib's Uint8Array
      // generic (ArrayBufferLike) trips the check, but the bytes are correct.
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    }))
  return serialize(sub)
}

/** Unsubscribe this device. Returns the endpoint that was removed, if any. */
export async function unsubscribeFromPush(): Promise<string | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return null
  const { endpoint } = sub
  await sub.unsubscribe()
  return endpoint
}
