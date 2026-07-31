/**
 * Low-level Resend send, shared by the delivery + reminder flows. Plain async
 * function (not a Convex function) — call it from any action. Returns a clean
 * status; full error detail goes to the logs (never persisted with PII).
 */
export async function sendViaResend(opts: {
  to: string
  subject: string
  html: string
  // Stable per logical email (e.g. `trial-<subId>-<daysLeft>`). Resend dedupes
  // same-key requests within ~24h, so a retried send can't deliver twice.
  idempotencyKey?: string
}): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM ?? 'Wonder <onboarding@resend.dev>'
  const appUrl = process.env.APP_URL ?? 'http://localhost:3000'
  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY not set' }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        headers: { 'List-Unsubscribe': `<${appUrl}/profile>` },
      }),
    })
    if (!res.ok) {
      console.error(`Resend send failed ${res.status}: ${(await res.text()).slice(0, 300)}`)
      return { ok: false, error: `Resend ${res.status}` }
    }
    return { ok: true }
  } catch (err) {
    console.error('Resend send error', err)
    return { ok: false, error: 'send failed' }
  }
}
