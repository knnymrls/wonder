// Holistic quality judge (eval-only, architecture doc §9 "decide by eval").
//
// The production split-judge (judge.ts) is a cheap conversion gate that scores
// essentially ONE axis (surprise) off the title/opener/takeaways — it never reads
// the body. That's too thin to decide a latency/quality trade (e.g. story
// critique-revise vs single-pass): a faster path can hold surprise while quietly
// losing prose craft, specificity, or structure. This judge reads the FULL
// article and scores it across the dimensions that actually make a Wonder good,
// so a strategy is compared on the whole picture, not one number.
//
// Pure: prompt assembly + zod parsing + deterministic length metrics. The model
// call lives in the eval action (uses a capable EVAL judge model).

import { z } from 'zod'

const score = z.number().int().min(1).max(5)

// Each dimension is scored 1 (poor) – 5 (excellent). They're meant to be roughly
// orthogonal so the vector is diagnostic, not one blurred "is it good" number.
export const qualitySchema = z.object({
  writingCraft: score, // sentence-level prose: voice, rhythm, economy; no AI boilerplate/hedging
  insight: score, // delivers genuine, non-obvious UNDERSTANDING — not just facts
  specificity: score, // anchored in concrete specifics (names, dates, numbers, vivid detail) vs vague
  structure: score, // real lede → escalating arc → kicker that lands; not formless or listy
  coherence: score, // flows; every paragraph earns its place; no padding, repetition, or drift
  holdsAttention: score, // would a curious reader keep going to the end?
  // The judge's read on whether the length is EARNED (independent of raw word count):
  lengthFit: z.enum(['too_thin', 'right', 'padded']),
  weakestLink: z.string(), // the single biggest weakness, one phrase — diagnostic
})

export type QualityResult = z.infer<typeof qualitySchema>

export type QualityValidation = { ok: true; data: QualityResult } | { ok: false; errors: string[] }

export function validateQuality(raw: unknown): QualityValidation {
  const result = qualitySchema.safeParse(raw)
  if (result.success) return { ok: true, data: result.data }
  return { ok: false, errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) }
}

export function qualityJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(qualitySchema) as Record<string, unknown>
}

// The six numeric dimensions, equal-weighted, as a single 1-5 composite. Reported
// ALONGSIDE the per-dimension vector so you can re-weight to taste — don't collapse
// to this number alone, it's a convenience, not the verdict.
const QUALITY_DIMENSIONS = [
  'writingCraft',
  'insight',
  'specificity',
  'structure',
  'coherence',
  'holdsAttention',
] as const

export function compositeQuality(q: QualityResult): number {
  const sum = QUALITY_DIMENSIONS.reduce((s, k) => s + q[k], 0)
  return +(sum / QUALITY_DIMENSIONS.length).toFixed(2)
}

export type LengthMetrics = { words: number; sections: number; avgWordsPerSection: number }

// Deterministic length — objective, no model. Pairs with the judge's lengthFit so
// you see both "how long is it" and "is the length earned".
export function lengthMetrics(sections: Array<{ body: string }>): LengthMetrics {
  const words = sections.reduce((n, s) => n + s.body.trim().split(/\s+/).filter(Boolean).length, 0)
  const n = sections.length || 1
  return { words, sections: sections.length, avgWordsPerSection: Math.round(words / n) }
}

export function buildQualityPrompt(article: {
  title: string
  angle?: string
  sections: Array<{ heading?: string; body: string }>
}): { system: string; user: string } {
  const system = [
    'You are a demanding magazine editor scoring ONE short learning article holistically. Read the WHOLE thing.',
    'Score each dimension 1-5 honestly — do NOT default high, and do not let one strong dimension inflate the others. A piece can be surprising but badly written, or polished but obvious.',
    '- writingCraft: sentence-level prose. Voice, rhythm, economy, confidence. Penalize AI boilerplate, hedging, clichés, and limp transitions.',
    '- insight: does it deliver genuine, non-obvious UNDERSTANDING — a reader ends smarter — versus reciting facts a summary would give?',
    '- specificity: is it anchored in concrete specifics (named people, dates, numbers, vivid detail) versus vague generality?',
    '- structure: a real lede (concrete hook, not a definition or "have you ever wondered"), an escalating arc, and a kicker that lands. Not formless or a list of facts.',
    '- coherence: does it flow, with every paragraph earning its place? Penalize padding, repetition, and topic drift.',
    '- holdsAttention: would a curious, well-read person actually keep reading to the end?',
    'lengthFit: "too_thin" (underdeveloped, skips the substance), "right" (earns its length), or "padded" (stretched with filler). Judge whether the length is EARNED, not the raw count.',
    'weakestLink: the single biggest weakness, in one short phrase.',
    'Return ONLY the JSON the schema asks for.',
  ].join('\n')
  const body = article.sections.map((s) => (s.heading ? `## ${s.heading}\n` : '') + s.body).join('\n\n')
  const user = [
    `Title: ${article.title}`,
    article.angle ? `Angle: ${article.angle}` : '',
    '',
    'Article:',
    body,
  ]
    .filter(Boolean)
    .join('\n')
  return { system, user }
}
