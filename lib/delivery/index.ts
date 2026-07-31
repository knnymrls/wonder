// Delivery wrappers (architecture doc §10; called from convex/internal/delivery.ts).
//
// Thin Resend (email) + Twilio (SMS) clients, lazily instantiated from env so
// importing this module has no side effects. Each returns a result object rather
// than throwing, so a delivery failure is recorded (deliveries row) not fatal.

import { Resend } from 'resend'
import twilio from 'twilio'

export type EmailArgs = { to: string; subject: string; html: string; from?: string }
export type SmsArgs = { to: string; body: string; from?: string }

export type EmailResult = { ok: true; id?: string } | { ok: false; error: string }
export type SmsResult = { ok: true; sid?: string } | { ok: false; error: string }

let resendClient: Resend | null = null
function resend(): Resend {
  return (resendClient ??= new Resend(process.env.RESEND_API_KEY))
}

export async function sendEmail(args: EmailArgs): Promise<EmailResult> {
  const from = args.from ?? process.env.RESEND_FROM ?? 'Wonder <hello@joinfindu.com>'
  try {
    const { data, error } = await resend().emails.send({
      from,
      to: args.to,
      subject: args.subject,
      html: args.html,
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true, id: data?.id }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

// Normalize common non-GSM-7 punctuation (smart quotes, em/en dashes, ellipsis)
// to ASCII, then drop anything still outside printable ASCII (special spaces,
// emoji). This is where SMS charset is enforced — generation no longer rejects
// an article over a curly quote in the teaser.
const GSM7_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[‘’‛′]/g, "'"], // curly / prime single quotes
  [/[“”″]/g, '"'], // curly double quotes
  [/[–—−]/g, '-'], // en dash, em dash, minus
  [/…/g, '...'], // ellipsis
]

export function toGsm7(text: string): string {
  let s = text
  for (const [re, rep] of GSM7_REPLACEMENTS) s = s.replace(re, rep)
  return s.replace(/[^ -~]/g, '')
}

// True if the (already normalized) body fits one GSM-7 segment.
export function isSingleSegment(body: string): boolean {
  return body.length <= 160 && /^[ -~]*$/.test(body)
}

export async function sendSms(args: SmsArgs): Promise<SmsResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const from = args.from ?? process.env.TWILIO_FROM
  if (!sid || !token || !from) return { ok: false, error: 'twilio env not configured' }
  try {
    const message = await twilio(sid, token).messages.create({
      from,
      to: args.to,
      body: toGsm7(args.body), // normalize to a single GSM-7 segment at send time
    })
    return { ok: true, sid: message.sid }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
