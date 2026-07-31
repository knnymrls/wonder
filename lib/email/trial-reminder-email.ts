/** Render the "your trial ends soon" nudge as an HTML email. Pure. */

export type TrialReminderInput = {
  daysLeft: number
  articleCount: number
  topics: string[]
}

const INK = '#2d2d2d'
const HEAD = '#574469'
const PLUM = '#6b5587'
const CREAM = '#fff7f2'
const SURFACE = '#fffdf9'
const ACCENT = '#df7a2c'
const CHIP_BG = '#fdecdd'
const MUTED = '#7c766d'
const FAINT = '#9b948b'
const LINE = '#ffdbc5'
const LINE_SOFT = '#f0e6da'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escAttr(s: string): string {
  return esc(s).replace(/"/g, '&quot;')
}

/** Value-recap line — mirrors the in-app paywall so the nudge feels earned. */
function recap(count: number, topics: string[]): string {
  if (count === 0) {
    return "You're just getting started — keep your daily wonders going."
  }
  const bits = [`explored ${count} wonder${count === 1 ? '' : 's'}`]
  if (topics.length) bits.push(`went deep on ${topics.slice(0, 3).join(', ')}`)
  const joined = bits.length > 1 ? `${bits[0]} and ${bits[1]}` : bits[0]
  return `So far you've ${joined}. Subscribe to keep them coming.`
}

function label(text: string): string {
  return `<p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${ACCENT};">${text}</p>`
}

export function renderTrialReminderEmail(
  input: TrialReminderInput,
  subscribeUrl: string,
  manageUrl: string,
): { subject: string; html: string } {
  const { daysLeft } = input
  const when =
    daysLeft <= 1 ? 'tomorrow' : `in ${daysLeft} days`
  const subject =
    daysLeft <= 1
      ? 'Your Wonder trial ends tomorrow'
      : `Your Wonder trial ends in ${daysLeft} days`

  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${CREAM};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Your daily wonders are ready to keep going.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};font-family:'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:20px;overflow:hidden;">

        <tr><td style="padding:26px 28px 18px;border-bottom:1px solid ${LINE};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="font-size:19px;font-weight:700;letter-spacing:-0.02em;color:${PLUM};">Wonder</td>
            <td align="right" style="font-size:12px;font-weight:600;letter-spacing:0.04em;color:${FAINT};">A new wonder every morning</td>
          </tr></table>
        </td></tr>

        <tr><td style="padding:26px 28px 4px;">
          <div style="margin:0 0 14px;">
            <span style="display:inline-block;margin:0 6px 6px 0;padding:5px 11px;font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:${ACCENT};background:${CHIP_BG};border-radius:999px;">Trial</span>
          </div>
          <h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-0.02em;color:${HEAD};">Your free trial ends ${esc(when)}</h1>
          <p style="margin:0 0 18px;font-size:17px;line-height:1.5;color:${MUTED};">${esc(recap(input.articleCount, input.topics))}</p>
        </td></tr>

        <tr><td style="padding:8px 28px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SURFACE};border:1px solid ${LINE_SOFT};border-left:4px solid ${ACCENT};border-radius:16px;">
            <tr><td style="padding:20px 22px;">
              ${label('Keep your rhythm')}
              <p style="margin:0;font-size:16px;line-height:1.55;font-weight:500;color:${HEAD};">A subscription keeps tomorrow's article, your history, and your daily learning rhythm intact.</p>
            </td></tr>
          </table>
        </td></tr>

        <tr><td align="center" style="padding:28px 28px 12px;">
          <a href="${escAttr(subscribeUrl)}" style="display:inline-block;background:${INK};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:14px 30px;border-radius:999px;">Subscribe to keep Wonder &rarr;</a>
        </td></tr>
        <tr><td align="center" style="padding:0 28px 32px;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:${FAINT};">No action needed if you do not want to continue.</p>
        </td></tr>

      </table>
      <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:${FAINT};max-width:560px;">
        You're getting this because email delivery is on for your Wonder account.
        <a href="${escAttr(manageUrl)}" style="color:${FAINT};text-decoration:underline;">Manage in your profile</a>.
      </p>
    </td></tr>
  </table>
</body>
</html>`

  return { subject, html }
}
