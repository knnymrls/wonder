import { v } from 'convex/values'

/** Shared enum validators used by both the schema and function arg validators. */

export const depthPreference = v.union(
  v.literal('light'),
  v.literal('balanced'),
  v.literal('deep'),
)

export const curiosityMode = v.union(
  v.literal('comfort_zone'),
  v.literal('adjacent'),
  v.literal('wild'),
)

// Legacy single-axis rating (pre reaction+reason). Kept as an optional schema
// field so existing rows validate; new writes use reaction/reason below.
export const feedbackRating = v.union(
  v.literal('more_like_this'),
  v.literal('less_like_this'),
  v.literal('too_easy'),
  v.literal('too_deep'),
)

// Reaction + reason feedback. The reaction is the primary emotional signal; the
// reason (only on a lukewarm/negative reaction) is the actionable diagnostic —
// each maps to a generation lever (depth, topic, angle).
export const feedbackReaction = v.union(
  v.literal('loved'),
  v.literal('meh'),
  v.literal('not_for_me'),
)

export const feedbackReason = v.union(
  v.literal('too_basic'), // → wants more depth
  v.literal('too_dense'), // → wants less depth
  v.literal('wrong_topic'), // → suppress this topic
  v.literal('boring_angle'), // → push more surprising angles
)
