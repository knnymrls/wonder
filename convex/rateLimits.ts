import { RateLimiter, HOUR } from '@convex-dev/rate-limiter'
import { components } from './_generated/api'

const DAY = 24 * HOUR

// Named rate limits for the paid, public generation surface. Tunable here.
//
// `generatePreview` is unauthenticated cold-traffic and costs real money per call
// (multiple LLM calls + best-of-N + a cover lookup), so it carries two limits:
//   - previewPerDevice: the free-taste → signup gate, keyed by the client's
//     anonymousId. Generous enough for genuine exploration, but stops a single
//     device from looping. (Bypassable by clearing the id — that's what the
//     global backstop is for.)
//   - previewGlobal: a singleton spend ceiling across ALL traffic, so even an
//     id-spoofing script can't run the bill past a known cap. Sized as a launch
//     backstop; raise as real traffic grows.
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  previewPerDevice: { kind: 'fixed window', rate: 50, period: DAY },
  // Shared pool for callers WITHOUT an anonymousId. Bounds the no-id population so
  // a missing/rotating id can't reach (and drain) the global ceiling and DoS real
  // users — they're capped here first. Raise once the client reliably sends an id.
  previewUnkeyed: { kind: 'fixed window', rate: 100, period: HOUR, shards: 3 },
  previewGlobal: { kind: 'fixed window', rate: 500, period: HOUR, shards: 5 },
  // Wallet circuit-breaker for the overnight daily cron: a hard ceiling on total
  // article generations per day across ALL users. Consumed inside claimDailySlot,
  // so even a fan-out bug or a runaway retry loop can't blow past this. Sized as a
  // launch backstop — raise as the paid user base grows.
  dailyGenerationGlobal: { kind: 'fixed window', rate: 500, period: DAY, shards: 5 },
  // Onboarding interest drill-down (`suggestTopics`). Authenticated + nano-cheap
  // (~$0.0002/call), so the real risk is a looping client, not spend. Token bucket
  // keyed by user: a generous burst capacity for fast clicking, refilled steadily.
  suggestTopicsPerUser: { kind: 'token bucket', rate: 120, period: HOUR, capacity: 40 },
  // Backstop across all callers (and the no-identity edge), so even a scripted
  // drill can't run unbounded. Sized well above any human drilling session.
  suggestTopicsGlobal: { kind: 'fixed window', rate: 3000, period: HOUR, shards: 5 },
})
