/** Small derived stats over a user's article history (client-side, pure). */

import { localDateKey } from '@/lib/time'

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

/**
 * Consecutive days (ending today, or yesterday if today's hasn't landed) with at
 * least one article. Keyed via the SAME tz-aware logic as the server's
 * currentStreakDays (localDateKey + 24h walk) so the streak shown on home matches
 * the one in the daily email/push. Defaults to the browser's zone, which equals
 * the user's stored zone in steady state.
 */
export function streakDays(
  articles: { createdAt: number }[],
  timeZone: string | undefined = browserTimeZone(),
): number {
  const DAY_MS = 24 * 60 * 60 * 1000
  const days = new Set(articles.map((a) => localDateKey(timeZone, a.createdAt)))
  let cursorMs = Date.now()
  if (!days.has(localDateKey(timeZone, cursorMs))) cursorMs -= DAY_MS
  let streak = 0
  for (let guard = 0; days.has(localDateKey(timeZone, cursorMs)) && guard < 1000; guard += 1) {
    streak += 1
    cursorMs -= DAY_MS
  }
  return streak
}

/** Most-frequent tags across the history, most common first. */
export function topTopics(articles: { tags: string[] }[], limit = 6): string[] {
  const freq = new Map<string, number>()
  for (const article of articles) {
    for (const tag of article.tags) freq.set(tag, (freq.get(tag) ?? 0) + 1)
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag]) => tag)
}
