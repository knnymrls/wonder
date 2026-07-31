// Runtime validation for the model's article JSON (architecture doc §8).
//
// The zod schema mirrors ArticleGenerationOutput exactly, so a validated parse
// drops straight into the contract (and through toGeneratedArticle into the
// render model). We use zod's own safeParse for validation and z.toJSONSchema
// for the OpenAI structured-outputs request — NOT the openai zod helper — to
// stay decoupled from zod-version/helper friction.

import { z } from 'zod'
import type { ArticleGenerationOutput } from './article-contract'

// The enum still guides the model (it's sent in the structured-output schema),
// but a topic outside these 6 buckets (sports, nature, health, business, …) made
// the model pick a 7th value, and a strict parse HARD-FAILED the whole article —
// the "We couldn't build that one" error. imageCategory only keys the cover's
// backstop palette, so an unexpected value must never fail generation: coerce it
// to 'culture' (the documented broadest default, see cover.ts), same philosophy
// as the smsPreview note below — a peripheral field can't sink the article.
const imageCategory = z
  .enum(['history', 'science', 'culture', 'ai', 'psychology', 'design'])
  .catch('culture')

// Structured visual — mirrors features/articles/types.ts ArticleVisual (nested {type, data, caption?}).
const visualSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('timeline'),
    caption: z.string().optional(),
    data: z.object({
      events: z.array(
        z.object({ date: z.string(), label: z.string(), detail: z.string().optional() }),
      ),
    }),
  }),
  z.object({
    type: z.literal('comparison_table'),
    caption: z.string().optional(),
    data: z.object({
      columns: z.array(z.string()),
      rows: z.array(z.object({ label: z.string(), cells: z.array(z.string()) })),
    }),
  }),
  z.object({
    type: z.literal('causal_chain'),
    caption: z.string().optional(),
    data: z.object({
      steps: z.array(z.object({ cause: z.string(), effect: z.string() })),
    }),
  }),
  z.object({
    type: z.literal('concept_map'),
    caption: z.string().optional(),
    data: z.object({
      nodes: z.array(z.object({ id: z.string(), label: z.string() })),
      edges: z.array(z.object({ from: z.string(), to: z.string(), relation: z.string() })),
    }),
  }),
])

export const articleOutputSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  topic: z.string().min(1),
  angle: z.string().min(1),
  sourceDetail: z.string(),
  contested: z.boolean(),
  tags: z.array(z.string()),
  readingTimeMinutes: z.number().int().positive(),
  sections: z.array(z.object({ heading: z.string().optional(), body: z.string() })).min(1),
  visual: visualSchema.optional(),
  takeaways: z.array(z.string()).length(3), // PRD: exactly 3
  conversationSpark: z.string().min(1),
  threads: z.array(z.object({ label: z.string(), seedPrompt: z.string() })).min(2).max(3),
  imageIntent: z.object({
    imageQuery: z.string().min(1),
    wikipediaTitle: z.string().optional(),
    depictable: z.boolean(),
    imageCategory,
  }),
  emailSubject: z.string().min(1),
  // Length only — GSM-7/charset normalization happens at the Twilio delivery
  // layer (lib/delivery). An em-dash or curly quote in the teaser must NOT fail
  // the whole article generation (the article itself is fine).
  smsPreview: z.string().max(160),
})

export type ParsedArticleOutput = z.infer<typeof articleOutputSchema>

// Compile-time guardrail: a validated parse must satisfy the hand-written
// contract. If the two ever drift, this line fails typecheck.
const _contractMatch = (x: ParsedArticleOutput): ArticleGenerationOutput => x
void _contractMatch

export type ValidationResult =
  | { ok: true; data: ParsedArticleOutput }
  | { ok: false; errors: string[] }

const VISUAL_TYPES = ['timeline', 'comparison_table', 'causal_chain', 'concept_map']

// Models often emit `null`, `{}`, or a wrong-typed object for an absent visual
// instead of omitting the field — which a strict optional rejects, failing the
// whole article. Treat anything that isn't a well-typed visual as absent so a bad
// visual never sinks an otherwise-good article.
function cleanVisual(v: unknown): unknown {
  if (
    v &&
    typeof v === 'object' &&
    typeof (v as { type?: unknown }).type === 'string' &&
    VISUAL_TYPES.includes((v as { type: string }).type)
  ) {
    return v
  }
  return undefined
}

function stripBadVisuals(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const obj = { ...(raw as Record<string, unknown>) }
  obj.visual = cleanVisual(obj.visual)
  if (Array.isArray(obj.sections)) {
    obj.sections = obj.sections.map((s) =>
      s && typeof s === 'object'
        ? { ...(s as Record<string, unknown>), visual: cleanVisual((s as Record<string, unknown>).visual) }
        : s,
    )
  }
  return obj
}

export function validateArticleOutput(raw: unknown): ValidationResult {
  const result = articleOutputSchema.safeParse(stripBadVisuals(raw))
  if (result.success) return { ok: true, data: result.data }
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  }
}

// JSON Schema for the OpenAI structured-outputs request (response_format).
export function articleOutputJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(articleOutputSchema) as Record<string, unknown>
}

// --- Phase-1 topic candidates (daily path, architecture doc §6) ------------
// The model proposes candidate {topic, angle, sourceDetail, ...}; the SLOT is
// assigned by the deterministic ledger (topic-selection.ts), not the model.

export const topicCandidatesSchema = z.object({
  candidates: z
    .array(
      z.object({
        topic: z.string().min(1),
        angle: z.string().min(1),
        sourceDetail: z.string(),
        factSensitive: z.boolean(),
        contested: z.boolean(),
      }),
    )
    .min(1)
    .max(6),
})

export type TopicCandidatesOutput = z.infer<typeof topicCandidatesSchema>

export type CandidatesValidation =
  | { ok: true; data: TopicCandidatesOutput }
  | { ok: false; errors: string[] }

export function validateTopicCandidates(raw: unknown): CandidatesValidation {
  const result = topicCandidatesSchema.safeParse(raw)
  if (result.success) return { ok: true, data: result.data }
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  }
}

export function topicCandidatesJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(topicCandidatesSchema) as Record<string, unknown>
}
