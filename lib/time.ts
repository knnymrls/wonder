/**
 * Local-time helpers for timezone-aware daily delivery.
 *
 * Uses `Intl` so IANA zones are resolved with correct DST offsets (no stored
 * offset to drift). If a zone is missing or invalid we fall back to UTC so a bad
 * value can never throw inside the cron.
 */

// Most users are US-based and the daily-delivery field defaults to a US morning,
// so users we haven't captured a zone for yet are treated as US Central. Real
// zones are captured client-side on app load (see components/store-user.tsx).
const DEFAULT_TIMEZONE = 'America/Chicago'

// Generate this long before the delivery time so the article is ready to email
// the instant the chosen minute arrives (generation can take a few minutes). The
// cron treats a user as due once they're within this lead of their next delivery.
export const GENERATION_LEAD_MS = 15 * 60 * 1000

function partsInZone(timeZone: string, atMs: number): { dateKey: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(atMs))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return { dateKey: `${get('year')}-${get('month')}-${get('day')}` }
}

/** Local YYYY-MM-DD, failing safe to the UTC date — the per-day idempotency key. */
export function localDateKey(timeZone: string | undefined, atMs: number): string {
  try {
    return partsInZone(timeZone || DEFAULT_TIMEZONE, atMs).dateKey
  } catch {
    return new Date(atMs).toISOString().slice(0, 10)
  }
}

/**
 * Offset (ms) to add to a UTC instant to get the zone's wall-clock reading at
 * that instant — i.e. (wallClockInterpretedAsUTC − instant). DST-correct because
 * it reads the actual zone at the given instant.
 */
function zoneOffsetMs(timeZone: string, instantMs: number): number {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(instantMs))
  const get = (t: string) => parseInt(p.find((x) => x.type === t)?.value ?? '', 10)
  let hour = get('hour')
  if (hour === 24) hour = 0
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'))
  return asUtc - instantMs
}

/** UTC instant for a wall-clock time (month is 1–12) in the given zone. */
function wallTimeToUtc(
  timeZone: string,
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
): number {
  const naive = Date.UTC(y, mo - 1, d, h, mi)
  // Subtract the offset at the naive instant, then re-evaluate at the corrected
  // instant so DST transitions (where the offset differs) land on the right side.
  let utc = naive - zoneOffsetMs(timeZone, naive)
  utc = naive - zoneOffsetMs(timeZone, utc)
  return utc
}

/**
 * UTC timestamp (ms) of the next moment the user's local clock reads
 * `deliveryTime` ("HH:mm" in their zone), strictly after `afterMs`. DST-correct.
 * This is the cron's per-user wake key. Falls back to interpreting `deliveryTime`
 * as UTC if the zone is missing/invalid.
 */
export function nextDeliveryAtUtc(
  timeZone: string | undefined,
  deliveryTime: string,
  afterMs: number,
): number {
  const [hs, ms] = deliveryTime.split(':')
  let h = parseInt(hs ?? '', 10)
  let mi = parseInt(ms ?? '', 10)
  if (Number.isNaN(h) || Number.isNaN(mi)) {
    h = 7
    mi = 0
  }
  const tz = timeZone || DEFAULT_TIMEZONE
  const DAY_MS = 24 * 60 * 60 * 1000
  try {
    const [y, mo, d] = partsInZone(tz, afterMs).dateKey.split('-').map(Number)
    let target = wallTimeToUtc(tz, y, mo, d, h, mi)
    if (target <= afterMs) {
      // Roll to the next local day (Date.UTC normalizes month/year rollover).
      const t = new Date(Date.UTC(y, mo - 1, d + 1))
      target = wallTimeToUtc(tz, t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), h, mi)
    }
    return target
  } catch {
    const dt = new Date(afterMs)
    let target = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), h, mi)
    if (target <= afterMs) target += DAY_MS
    return target
  }
}
