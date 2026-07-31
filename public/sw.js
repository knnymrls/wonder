/* Wonder service worker — Web Push only (no offline caching).
   Registered on demand when a user enables push (see lib/push-client.ts). */

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'Wonder', body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Wonder'
  const options = {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: 'wonder-daily', // collapse repeats into one notification
    data: { url: data.url || '/home' },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data && event.notification.data.url) || '/home'
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        // Focus an existing tab on that article if open; otherwise open one.
        for (const client of clients) {
          if (client.url.includes(target) && 'focus' in client) return client.focus()
        }
        return self.clients.openWindow(target)
      }),
  )
})
