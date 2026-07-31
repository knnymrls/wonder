/**
 * Server-side analytics for Convex. Posts directly to PostHog's capture API over
 * `fetch`, so it works in BOTH Convex runtimes — the default V8 isolate (queries,
 * mutations, plain actions like the daily generator) and `'use node'` actions
 * (the Stripe webhook). No SDK, no runtime split.
 *
 * `distinctId` must be the Clerk user id (the JWT `subject`) so server events
 * land on the SAME PostHog person the browser identifies with `user.id`
 * (see lib/analytics.ts → identifyUser).
 *
 * No-ops when POSTHOG_KEY isn't set on the deployment. Set it with:
 *   npx convex env set POSTHOG_KEY <your PostHog project API key>
 *   npx convex env set POSTHOG_HOST https://us.i.posthog.com   # optional
 */

// Server-only events — the reliable, backend-truth signals the client can't
// emit (webhook lifecycle, cron generation). Kept separate from the client
// funnel union in lib/analytics.ts on purpose (Convex must not import posthog-js).
type ServerAnalyticsEvent =
  | 'trial_started'
  | 'subscription_started'
  | 'subscription_cancelled'
  | 'payment_failed'
  | 'daily_article_generated'
  // A daily article was delivered to the user via a channel (email/sms/push).
  | 'notification_sent'

type ServerEvent = {
  distinctId: string
  event: ServerAnalyticsEvent
  properties?: Record<string, unknown>
}

/**
 * Report a server-side exception to PostHog Error Tracking. Posts a `$exception`
 * event in the same shape the browser SDK sends, so backend failures — daily
 * generation, the Stripe webhook, delivery — land in the same dashboard as
 * client crashes instead of dying silently in the logs. Best-effort and
 * swallow-safe: never throws (it's called from inside catch blocks), and no-ops
 * when POSTHOG_KEY isn't set. Pass the Clerk user id as `distinctId` when known
 * so the error links to the affected person.
 */
export async function captureServerException(
  error: unknown,
  opts?: { distinctId?: string; context?: Record<string, unknown> },
): Promise<void> {
  const key = process.env.POSTHOG_KEY
  if (!key) return
  const host = process.env.POSTHOG_HOST ?? 'https://us.i.posthog.com'
  const err = error instanceof Error ? error : new Error(String(error))
  try {
    await fetch(`${host}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        event: '$exception',
        distinct_id: opts?.distinctId ?? 'server',
        properties: {
          $exception_list: [
            {
              type: err.name,
              value: err.message,
              mechanism: { handled: true, synthetic: false },
            },
          ],
          $exception_message: err.message,
          $exception_type: err.name,
          $exception_stack_trace_raw: err.stack,
          ...opts?.context,
        },
      }),
    })
  } catch (e) {
    console.error('[analytics] exception capture failed', e)
  }
}

export async function captureServer(
  events: ServerEvent | ServerEvent[],
): Promise<void> {
  const key = process.env.POSTHOG_KEY
  if (!key) return
  const list = Array.isArray(events) ? events : [events]
  if (list.length === 0) return

  const host = process.env.POSTHOG_HOST ?? 'https://us.i.posthog.com'
  try {
    await Promise.all(
      list.map((e) =>
        fetch(`${host}/capture/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: key,
            event: e.event,
            distinct_id: e.distinctId,
            properties: e.properties,
          }),
        }),
      ),
    )
  } catch (err) {
    // Analytics must never break a webhook or a generation — log and move on.
    console.error('[analytics] server capture failed', err)
  }
}
