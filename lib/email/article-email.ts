/** Render a generated article as an HTML email. Pure — no Convex/Resend imports. */

import type { InlineMedia } from '@/features/articles/types'
import { emailPreheader, streakBadge } from '@/lib/streak-copy'

export type ArticleEmailInput = {
  title: string
  subtitle: string
  sections: { heading?: string; body: string }[]
  takeaways: string[]
  conversationSpark: string
  readingTimeMinutes: number
  tags: string[]
  /** Resolved inline images; bodies carry {{media:K}} markers indexing this. */
  media?: InlineMedia[]
}

// Palette mirrors the app design system (design.md + globals.css). Email clients
// can't run OKLCH or CSS vars, so these are the sRGB equivalents of our tokens.
const INK = '#2d2d2d' // primary text
const HEAD = '#574469' // deep plum — article titles (≈ --wa-head)
const PLUM = '#6b5587' // brand plum — wordmark + spark
const CREAM = '#fff7f2' // page canvas
const SURFACE = '#fffdf9' // warm near-white inner-card surface (≈ --wa-surface)
const ACCENT = '#df7a2c' // warm orange accent — chips, labels, dots (≈ --wa-accent)
const CHIP_BG = '#fdecdd' // pale peach chip fill
const MUTED = '#7c766d' // muted body/subtitle (≈ --wa-muted)
const FAINT = '#9b948b' // faint meta / footer (≈ --wa-faint)
const LINE = '#ffdbc5' // peach card hairline (card-line)
const LINE_SOFT = '#f0e6da' // softer warm hairline for inner surfaces (≈ --wa-border)

// The email is a *teaser*: enough to hook, not the whole article. The full read —
// glossary previews, structured visuals, takeaways, keep/save — lives in the app,
// so the email opens the story and the CTA pulls the reader in.
const LEDE_PARAGRAPHS = 2

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// For values placed inside a "double-quoted" HTML attribute (src, alt): also
// escape the quote so a value with a `"` (e.g. a Wikipedia title like
// '"Weird Al" Yankovic', or an odd image URL) can't break out of the attribute.
function escAttr(s: string): string {
  return esc(s).replace(/"/g, '&quot;')
}

const MEDIA_MARKER = /^\{\{\s*media\s*:\s*(\d+)\s*\}\}$/
// Leftover token from an older generation — stripped so a raw token never ships.
const STRAY_TOKEN = /\{\{\s*(?:img|media)\s*:[^}]*\}\}/gi

/** Uppercase orange eyebrow label — the app's section-label treatment. */
function label(text: string): string {
  return `<p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${ACCENT};">${text}</p>`
}

/**
 * The opening of the article as the teaser hook — the first few real text
 * paragraphs in reading order, skipping media markers and stray tokens. Returns
 * the rendered HTML and whether the article runs longer (so we can hint "more").
 */
function lede(
  sections: ArticleEmailInput['sections'],
  max: number,
): { html: string; total: number } {
  const all: string[] = []
  for (const s of sections) {
    for (const raw of s.body.split(/\n\n+/)) {
      const p = raw.trim()
      if (!p || MEDIA_MARKER.test(p)) continue
      const text = p.replace(STRAY_TOKEN, '').replace(/\s{2,}/g, ' ').trim()
      if (text) all.push(text)
    }
  }
  const html = all
    .slice(0, max)
    .map(
      (t) =>
        `<p style="margin:0 0 18px;font-size:16px;line-height:1.7;color:${INK};">${esc(t)}</p>`,
    )
    .join('')
  return { html, total: all.length }
}

export function renderArticleEmail(
  article: ArticleEmailInput,
  articleUrl: string,
  manageUrl: string,
  streak = 0,
): { subject: string; html: string } {
  // Tags become pale-peach chips (matching .wa-chip); reading time is the byline.
  const chips = article.tags
    .slice(0, 3)
    .map(
      (t) =>
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 11px;font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:${ACCENT};background:${CHIP_BG};border-radius:999px;">${esc(t)}</span>`,
    )
    .join('')

  // A single hero image (the article's first resolved figure) — gives the teaser
  // a visual without dumping every inline image into the inbox.
  const heroMedia = article.media?.[0]
  const hero = heroMedia
    ? `<tr><td style="padding:6px 28px 2px;">
        <img src="${escAttr(heroMedia.imageUrl)}" alt="${escAttr(heroMedia.alt)}" style="width:100%;border-radius:14px;display:block;background:${LINE};" />
      </td></tr>`
    : ''

  const { html: ledeHtml, total } = lede(article.sections, LEDE_PARAGRAPHS)
  const hasMore = total > LEDE_PARAGRAPHS

  // "In this wonder" — section headings tease the scope (what's covered) without
  // giving away the answers, so the click still has a payoff.
  const headings = article.sections
    .map((s) => s.heading)
    .filter((h): h is string => Boolean(h))
  const inThisWonder =
    headings.length >= 2
      ? `<tr><td style="padding:10px 28px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SURFACE};border:1px solid ${LINE_SOFT};border-radius:16px;">
            <tr><td style="padding:22px;">
              ${label('In this wonder')}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${headings
                  .map(
                    (h) =>
                      `<tr>
                        <td valign="top" style="padding:0 0 12px;">
                          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                            <td valign="top" style="width:18px;padding-right:12px;">
                              <div style="width:7px;height:7px;margin-top:7px;border-radius:50%;background:${ACCENT};"></div>
                            </td>
                            <td valign="top" style="font-size:15px;line-height:1.5;font-weight:500;color:${HEAD};">${esc(h)}</td>
                          </tr></table>
                        </td>
                      </tr>`,
                  )
                  .join('')}
              </table>
            </td></tr>
          </table>
        </td></tr>`
      : ''

  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${CREAM};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(emailPreheader(article.subtitle, streak))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};font-family:'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:20px;overflow:hidden;">

        <!-- Header: wordmark + hairline -->
        <tr><td style="padding:26px 28px 18px;border-bottom:1px solid ${LINE};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="font-size:19px;font-weight:700;letter-spacing:-0.02em;color:${PLUM};">Wonder</td>
            <td align="right" style="font-size:12px;font-weight:600;letter-spacing:0.04em;color:${FAINT};">A new wonder every morning</td>
          </tr></table>
        </td></tr>

        <!-- Title block -->
        <tr><td style="padding:26px 28px 4px;">
          ${chips ? `<div style="margin:0 0 14px;">${chips}</div>` : ''}
          <h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-0.02em;color:${HEAD};">${esc(article.title)}</h1>
          <p style="margin:0 0 14px;font-size:17px;line-height:1.5;color:${MUTED};">${esc(article.subtitle)}</p>
          <p style="margin:0;font-size:12px;font-weight:600;letter-spacing:0.04em;color:${FAINT};">${article.readingTimeMinutes} min read${
            streakBadge(streak) ? `&nbsp;&nbsp;·&nbsp;&nbsp;<span style="color:${ACCENT};">${streakBadge(streak)}</span>` : ''
          }</p>
        </td></tr>

        <!-- Hero image -->
        ${hero}

        <!-- Lede (the hook) -->
        <tr><td style="padding:18px 28px 0;">
          ${ledeHtml}
          ${hasMore ? `<p style="margin:2px 0 0;font-size:14px;font-weight:600;color:${ACCENT};">Continued in the app &rarr;</p>` : ''}
        </td></tr>

        <!-- In this wonder -->
        ${inThisWonder}

        <!-- Conversation spark surface -->
        <tr><td style="padding:16px 28px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SURFACE};border:1px solid ${LINE_SOFT};border-left:4px solid ${ACCENT};border-radius:16px;">
            <tr><td style="padding:20px 22px;">
              ${label('Conversation spark')}
              <p style="margin:0;font-size:16px;line-height:1.55;font-weight:500;color:${HEAD};">${esc(article.conversationSpark)}</p>
            </td></tr>
          </table>
        </td></tr>

        <!-- CTA pill -->
        <tr><td align="center" style="padding:28px 28px 12px;">
          <a href="${escAttr(articleUrl)}" style="display:inline-block;background:${INK};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:14px 30px;border-radius:999px;">Keep reading in the app &rarr;</a>
        </td></tr>
        <tr><td align="center" style="padding:0 28px 32px;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:${FAINT};">The rest of the story, the takeaways, and the sources are waiting for you.</p>
        </td></tr>

      </table>
      <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:${FAINT};max-width:560px;">
        You're getting this because you turned on email delivery.
        <a href="${escAttr(manageUrl)}" style="color:${FAINT};text-decoration:underline;">Manage in your profile</a>.
      </p>
    </td></tr>
  </table>
</body>
</html>`

  // Subject stays the clean article title (the hook). The streak rides in the
  // preheader instead, so it still shows in the inbox without crowding the title.
  return { subject: article.title, html }
}
