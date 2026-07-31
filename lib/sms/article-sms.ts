// SMS teaser for the daily article (mirrors lib/email/article-email.ts). Kept
// short and link-forward; normalized to GSM-7 here so the body is send-ready.

import { toGsm7 } from './gsm7'

export type ArticleSmsInput = {
  title: string
  readingTimeMinutes: number
}

/**
 * A compact one-message teaser pointing at the full read, GSM-7 normalized.
 * Carries the TCPA-required opt-out instruction on every send. Honoring STOP
 * still requires Twilio Advanced Opt-Out (enabled on the Messaging Service) or
 * an inbound webhook that flips `smsEnabled` off — the body alone doesn't.
 */
export function renderArticleSms(article: ArticleSmsInput, url: string): string {
  return toGsm7(
    `Today's Wonder — ${article.title} (${article.readingTimeMinutes} min read)\n${url}\nReply STOP to opt out.`,
  )
}
