// Topic-selection engine — the personalization brain (architecture doc §6).
//
// Hybrid by design: a cheap LLM proposes creative candidates, but the MIX and
// NOVELTY are enforced by deterministic code here (the LLM is great at surprising
// adjacencies and terrible at remembering what it wrote 40 days ago). Everything
// in this file is pure and side-effect-free so it runs identically inside a
// Convex query, a scheduled job, or a unit test.

import type { ArticleGenerationInput } from './article-contract'
import type { CuriosityMode } from '@/features/profile/types'
import { OPENER_ARCHETYPES, type OpenerArchetype } from './voice'

export type Slot = 'direct' | 'adjacent' | 'wild'

export const SLOTS: readonly Slot[] = ['direct', 'adjacent', 'wild'] as const

// Target mix (percent shares) per curiosity mode. The 20/10 adjacent/wild quotas
// are STRUCTURAL — they guarantee a steady drip of surprising topics.
export const MIX_BY_MODE: Record<CuriosityMode, Record<Slot, number>> = {
  comfort_zone: { direct: 85, adjacent: 12, wild: 3 },
  adjacent: { direct: 70, adjacent: 20, wild: 10 },
  wild: { direct: 50, adjacent: 30, wild: 20 },
}

// Backwards-compatible default (the `adjacent` mode is the product default).
export const defaultTopicMix: ArticleGenerationInput['topicMix'] = {
  direct: MIX_BY_MODE.adjacent.direct,
  adjacent: MIX_BY_MODE.adjacent.adjacent,
  wild: MIX_BY_MODE.adjacent.wild,
}

// A candidate produced by the phase-1 call, after retrieval-grounded angle
// authoring (§6). `angle` must be grounded in `sourceDetail` — the specific
// retrieved fact that sparked it — not invented from parametric memory.
export type TopicCandidate = {
  topic: string
  slot: Slot
  angle: string
  sourceDetail: string
  factSensitive: boolean
  contested: boolean
  embedding?: number[]
}

const COLD_START_FORCE_DIRECT_BELOW = 2 // first articles favor direct (§6)

// --- Mix enforcement: rolling ledger, not dice -----------------------------

// Pick the most under-served slot vs the mode's target, given the user's recent
// slot history. Deterministic. Empty history → highest-target slot (direct),
// which is also the right cold-start bias.
export function pickSlot(recentSlots: readonly Slot[], mode: CuriosityMode): Slot {
  const target = MIX_BY_MODE[mode]
  const total = recentSlots.length
  const counts: Record<Slot, number> = { direct: 0, adjacent: 0, wild: 0 }
  for (const s of recentSlots) counts[s] += 1

  let best: Slot = 'direct'
  let bestDeficit = -Infinity
  for (const slot of SLOTS) {
    const actualShare = total === 0 ? 0 : (counts[slot] / total) * 100
    const deficit = target[slot] - actualShare
    if (deficit > bestDeficit) {
      bestDeficit = deficit
      best = slot
    }
  }
  return best
}

// Cold-start aware slot selection: force `direct` for the first couple of
// articles (highest hit-rate, lowest "random" churn risk), then defer to the
// ledger as signal accrues.
export function selectSlot(args: {
  recentSlots: readonly Slot[]
  mode: CuriosityMode
  historyCount: number
}): Slot {
  if (args.historyCount < COLD_START_FORCE_DIRECT_BELOW) return 'direct'
  return pickSlot(args.recentSlots, args.mode)
}

// --- Novelty: embeddings + cosine, not "be original" prompting --------------

export const NOVELTY_COSINE_THRESHOLD = 0.9

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

// Max similarity of a candidate vs the user's trailing history vectors.
export function maxSimilarity(
  candidate: readonly number[],
  history: readonly (readonly number[])[],
): number {
  let max = 0
  for (const past of history) {
    const sim = cosineSimilarity(candidate, past)
    if (sim > max) max = sim
  }
  return max
}

// A candidate is novel if it's below the cosine threshold vs everything in the
// trailing-60-day history. Candidates with no embedding are treated as novel
// (the caller is responsible for embedding before this gate matters).
export function isNovel(
  candidate: TopicCandidate,
  history: readonly (readonly number[])[],
  threshold: number = NOVELTY_COSINE_THRESHOLD,
): boolean {
  if (!candidate.embedding) return true
  return maxSimilarity(candidate.embedding, history) < threshold
}

// Pick the best candidate for the chosen slot, guaranteeing a result whenever any
// candidate exists — the daily must NEVER silently skip a day. A blank day breaks
// the reader's streak through no fault of theirs, and starves exactly the most
// engaged users (long history → harder to clear the novelty bar). Preference:
//   1. first NOVEL candidate in the target slot — novel + on-mix (the ideal);
//   2. fallback — the MOST-novel candidate available (lowest similarity to
//      history), preferring the slot but accepting any. A slightly-adjacent
//      wonder beats an empty day; novelty is best-effort, not all-or-nothing.
// Returns undefined ONLY when there are zero candidates (a generation failure the
// caller must handle, e.g. by regenerating — not a novelty skip).
export function selectCandidate(
  candidates: readonly TopicCandidate[],
  slot: Slot,
  history: readonly (readonly number[])[],
  threshold: number = NOVELTY_COSINE_THRESHOLD,
): TopicCandidate | undefined {
  const inSlot = candidates.filter((c) => c.slot === slot)
  const novel = inSlot.find((c) => isNovel(c, history, threshold))
  if (novel) return novel
  // Nothing cleared the novelty bar — ship the freshest available rather than
  // nothing. A vector-less candidate counts as maximally novel (similarity 0).
  const pool = inSlot.length > 0 ? inSlot : candidates
  if (pool.length === 0) return undefined
  const sim = (c: TopicCandidate) => (c.embedding ? maxSimilarity(c.embedding, history) : 0)
  return pool.reduce((best, c) => (sim(c) < sim(best) ? c : best))
}

// --- "Facts already told" dedup (§6) ---------------------------------------
// Beyond topic-cosine: don't re-deliver the same punchline ("octopuses have
// three hearts") under a different topic. Compare a candidate's key claims to
// the user's accumulated set.

export function normalizeFact(fact: string): string {
  return fact.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function sharesToldFact(candidateFacts: readonly string[], factsTold: ReadonlySet<string>): boolean {
  return candidateFacts.some((f) => factsTold.has(normalizeFact(f)))
}

// --- Structural dedup: opener-archetype rotation (§6) -----------------------
// Rotate the opening rhetorical move so different topics don't all "feel the
// same." Pick the archetype least recently used (not in the last `window`).

export function pickOpenerArchetype(
  recentArchetypes: readonly OpenerArchetype[],
  window: number = 3,
): OpenerArchetype {
  const recent = new Set(recentArchetypes.slice(-window))
  const fresh = OPENER_ARCHETYPES.find((a) => !recent.has(a))
  return fresh ?? OPENER_ARCHETYPES[0]
}
