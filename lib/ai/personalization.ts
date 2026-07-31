// Turn recent article feedback into generation levers (architecture doc §6).
// Pure + side-effect-free so it runs identically in a Convex query or a unit
// test. The reaction+reason signal maps to three levers:
//   • loved / not-for-me + wrong_topic → topic boost / suppress
//   • too_basic / too_dense           → depth nudge (± one step)
//   • boring_angle (repeated)         → push for a more surprising angle

import type { DepthPreference } from '@/features/profile/types'
import type { FeedbackReaction, FeedbackReason } from '@/features/articles/types'

export type FeedbackEntry = {
  reaction: FeedbackReaction
  reason?: FeedbackReason
  tags: string[]
  topic: string
}

export type FeedbackSignal = {
  lovedTopics: string[]
  dislikedTopics: string[]
  depthNudge: -1 | 0 | 1
  boringAngle: boolean
}

const MAX_TOPICS = 6
const BORING_ANGLE_THRESHOLD = 2

function pushUnique(out: string[], seen: Set<string>, values: string[]) {
  for (const value of values) {
    const t = value.trim()
    if (!t) continue
    const key = t.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(t)
  }
}

export function deriveFeedbackSignal(entries: FeedbackEntry[]): FeedbackSignal {
  const lovedSeen = new Set<string>()
  const loved: string[] = []
  const dislikedSeen = new Set<string>()
  const disliked: string[] = []
  let depth = 0
  let boring = 0

  for (const e of entries) {
    if (e.reaction === 'loved') {
      pushUnique(loved, lovedSeen, [...e.tags, e.topic])
    } else if (e.reaction === 'not_for_me' || e.reason === 'wrong_topic') {
      pushUnique(disliked, dislikedSeen, [...e.tags, e.topic])
    }
    if (e.reason === 'too_basic') depth += 1
    else if (e.reason === 'too_dense') depth -= 1
    if (e.reason === 'boring_angle') boring += 1
  }

  // On conflict, loved wins — never both boost and suppress the same topic.
  const dislikedFinal = disliked.filter((t) => !lovedSeen.has(t.toLowerCase()))

  return {
    lovedTopics: loved.slice(0, MAX_TOPICS),
    dislikedTopics: dislikedFinal.slice(0, MAX_TOPICS),
    depthNudge: depth > 0 ? 1 : depth < 0 ? -1 : 0,
    boringAngle: boring >= BORING_ANGLE_THRESHOLD,
  }
}

const DEPTH_ORDER: readonly DepthPreference[] = ['light', 'balanced', 'deep']

/**
 * The depth to generate at THIS time = the user's base preference nudged one step
 * by recent "too basic / too dense" feedback (clamped). Never overwrites their
 * stored setting — it's a per-generation adjustment.
 */
export function adjustDepth(base: DepthPreference, nudge: number): DepthPreference {
  const i = DEPTH_ORDER.indexOf(base)
  const idx = i < 0 ? 1 : i // unknown base → treat as 'balanced'
  const next = Math.max(0, Math.min(DEPTH_ORDER.length - 1, idx + Math.sign(nudge)))
  return DEPTH_ORDER[next]
}
