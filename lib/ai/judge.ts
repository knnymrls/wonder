// Split LLM-as-judge (architecture doc §9).
//
// Two gates, scored in one cheap call (ideally a different model family than the
// writer, to dodge self-preference bias): "correct" (non-median angle, non-
// clichéd opener, contested claims not stated as settled) AND "interesting"
// (names the one thing a curious, well-read person wouldn't already know).
// Pure: prompt assembly + zod parsing; the model call lives in the action.

import { z } from 'zod'
import type { ArticleGenerationOutput } from './article-contract'

export const judgeSchema = z.object({
  angleNonMedian: z.boolean(), // is the angle a specific, non-obvious lens?
  openerNonCliched: z.boolean(), // does it avoid the banned openers?
  contestedNotStatedAsSettled: z.boolean(), // contested claims attributed, not asserted?
  surpriseScore: z.number().int().min(1).max(5), // 1=obvious, 5=genuinely surprising
  surpriseThing: z.string(), // name the one surprising fact/connection
})

export type JudgeResult = z.infer<typeof judgeSchema>

export type JudgeValidation = { ok: true; data: JudgeResult } | { ok: false; errors: string[] }

export function validateJudge(raw: unknown): JudgeValidation {
  const result = judgeSchema.safeParse(raw)
  if (result.success) return { ok: true, data: result.data }
  return { ok: false, errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) }
}

export function judgeJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(judgeSchema) as Record<string, unknown>
}

const DEFAULT_MIN_SURPRISE = 3

// Quality gate: non-median angle + non-clichéd opener + clears the surprise bar.
// `contestedNotStatedAsSettled` is intentionally NOT a hard gate here — it's a
// SAFETY/advisory signal (still computed + tracked). Contested-topic safety is
// enforced at generation (attributed-framing prompt on contested topics); as a
// binary judge output it's too noisy to gate quality on without false-failing
// plenty of perfectly good non-contested articles.
export function judgePasses(j: JudgeResult, minSurprise: number = DEFAULT_MIN_SURPRISE): boolean {
  return j.angleNonMedian && j.openerNonCliched && j.surpriseScore >= minSurprise
}

// Compact judge prompt — feed only what the gates need (keeps the call cheap).
export function buildJudgePrompt(out: ArticleGenerationOutput): { system: string; user: string } {
  const opener = out.sections[0]?.body.slice(0, 400) ?? ''
  const system = [
    'You are an editor scoring one short learning article against a rubric.',
    'Return ONLY the JSON the schema asks for.',
    'Boolean gates: judge the article TEXT itself; default TRUE and mark FALSE only on a CLEAR violation.',
    'angleNonMedian: FALSE only if the angle is an obvious, generic summary of the topic.',
    'openerNonCliched: FALSE only if the opener uses a cliché — a rhetorical "Have you ever wondered", a dictionary definition ("X is defined as"), or throat-clearing preamble.',
    'contestedNotStatedAsSettled: FALSE only if the text states a genuinely CONTESTED claim (one informed people actively dispute) as settled fact. Judge the text independently — do NOT rely on any self-reported flag about whether the topic is contested.',
    'surpriseScore 1-5: score honestly, do NOT default high — would a curious, well-read person learn something genuinely non-obvious? (5 = surprising, 1 = obvious)',
    'surpriseThing: name the single most surprising fact or connection (or "none").',
  ].join('\n')
  const user = [
    `Title: ${out.title}`,
    `Angle: ${out.angle}`,
    `Contested topic: ${out.contested ? 'yes' : 'no'}`,
    `Opener: ${opener}`,
    `Takeaways: ${out.takeaways.join(' | ')}`,
  ].join('\n')
  return { system, user }
}
