import type { QueryCtx, MutationCtx } from '../_generated/server'
import type { Id } from '../_generated/dataModel'
import { localDateKey } from '../../lib/time'

const DAY_MS = 24 * 60 * 60 * 1000
// Bound the read: a streak this long is rare and still reads as "huge". Without a
// cap, a power user's entire daily history would be scanned on every delivery.
const STREAK_WINDOW_DAYS = 120

/**
 * The reader's current streak — consecutive days, in THEIR local timezone, ending
 * today (or yesterday if today's hasn't landed yet) with at least one article of
 * ANY source (daily, a deep-dive, or the claimed day-1 preview). This matches the
 * client's streakDays, which runs over articles.list (all sources) — keeping the
 * number in the email/push identical to the one on home. It's the engagement
 * habit: any day you read something on Wonder counts.
 *
 * Anchoring on yesterday-if-no-today means a user who hasn't received today's
 * article yet still sees their streak intact (not prematurely "broken"). The 24h
 * walk is a hair imprecise across DST (±1 day, twice a year) — fine for a
 * motivational counter. (The client caps at its 30-article window, so for 30+ day
 * streaks home may read lower than the email; benign and rare.)
 */
export async function currentStreakDays(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  nowMs: number,
): Promise<number> {
  const user = await ctx.db.get('users', userId)
  const tz = user?.timezone
  const articles = await ctx.db
    .query('articles')
    .withIndex('by_userId_and_createdAt', (q) =>
      q.eq('userId', userId).gte('createdAt', nowMs - STREAK_WINDOW_DAYS * DAY_MS),
    )
    .collect()
  const days = new Set(articles.map((a) => localDateKey(tz, a.createdAt)))
  if (days.size === 0) return 0

  // Anchor on today if there's an article today, else yesterday.
  let cursorMs = nowMs
  if (!days.has(localDateKey(tz, cursorMs))) cursorMs -= DAY_MS

  let streak = 0
  // Guard caps the walk at the read window so a data quirk can't loop unbounded.
  for (let guard = 0; guard <= STREAK_WINDOW_DAYS + 1; guard += 1) {
    if (!days.has(localDateKey(tz, cursorMs))) break
    streak += 1
    cursorMs -= DAY_MS
  }
  return streak
}
