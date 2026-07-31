// Shared streak framing so the daily email subject, the push title, and the home
// screen all speak the same language. Pure + tiny — no imports.
//
// We only surface a streak at 2+: a brand-new reader has nothing to "protect"
// yet, and dangling a 1-day streak reads as pressure, not reward.

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365] as const

export function isStreakMilestone(streak: number): boolean {
  return (STREAK_MILESTONES as readonly number[]).includes(streak)
}

/** Inbox PREVIEW line (preheader) for the daily email. The streak lives here, not
 *  in the subject — it still shows in the inbox (driving the open) but leaves the
 *  subject as the clean article title. Below 2, fall back to the subtitle so the
 *  preview is still useful. */
export function emailPreheader(subtitle: string, streak: number): string {
  return streak >= 2 ? `🔥 ${streak}-day streak — today's wonder is here` : subtitle
}

/** A short in-body streak badge ("🔥 7-day streak"), or null below 2. */
export function streakBadge(streak: number): string | null {
  return streak >= 2 ? `🔥 ${streak}-day streak` : null
}

/** Push notification title — celebrates milestones, otherwise marks the day. */
export function pushTitleWithStreak(streak: number): string {
  if (streak < 2) return 'Today on Wonder'
  if (isStreakMilestone(streak)) return `🔥 ${streak}-day streak!`
  return `Day ${streak} on Wonder 🔥`
}

/** A short celebratory line for the home screen at a milestone (else null). */
export function streakMilestoneMessage(streak: number): string | null {
  if (!isStreakMilestone(streak)) return null
  if (streak >= 365) return 'A full year of wonder. Extraordinary.'
  if (streak >= 100) return `${streak} days straight — you're unstoppable.`
  if (streak >= 30) return `${streak}-day streak. This is a real habit now.`
  if (streak >= 14) return `Two weeks straight. You're on fire.`
  if (streak >= 7) return `A full week of wonder. Keep it going.`
  return `${streak} days in a row — nice momentum.`
}
