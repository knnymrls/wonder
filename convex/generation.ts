import { v } from 'convex/values'
import { action, internalAction, internalMutation, internalQuery } from './_generated/server'
import { internal } from './_generated/api'
import type { Id, Doc } from './_generated/dataModel'
import {
  articleContent,
  articleCover,
  articleSections,
  articleMedia,
  articleGlossary,
  articleCallouts,
} from './model/articleValidators'
import { getCurrentUser } from './model/users'
import { captureServer } from './model/analytics'
import { rateLimiter } from './rateLimits'
import type { ArticleCoverData } from '../features/articles/types'
import type { ArticleImageIntent } from '../lib/ai/article-contract'
import { createOpenAIProvider, MODEL_IDS, type ModelProvider } from '../lib/ai/model'
import { buildSystemPrefix, buildSinglePassSystemPrefix, buildUserMessage, PROMPT_VERSION } from '../lib/ai/prompt'
import {
  articleOutputJsonSchema,
  validateArticleOutput,
  topicCandidatesJsonSchema,
  validateTopicCandidates,
  type ParsedArticleOutput,
} from '../lib/ai/output-schema'
import { buildJudgePrompt, judgeJsonSchema, judgePasses, validateJudge } from '../lib/ai/judge'
import { resolveCover, type ResolvedCover } from '../lib/ai/images-client'
import { extractImageEntities, resolveInlineMedia } from '../lib/ai/inline-media'
import { extractGlossaryTerms, resolveGlossary } from '../lib/ai/glossary'
import { extractCallouts } from '../lib/ai/callouts'
import { verifyAndRevise } from '../lib/ai/verify'
import { deterministicCover } from '../lib/ai/cover'
import { selectSlot, selectCandidate, normalizeFact, type Slot, type TopicCandidate } from '../lib/ai/topic-selection'
import { OPENER_ARCHETYPES } from '../lib/ai/voice'
import {
  deriveFeedbackSignal,
  adjustDepth,
  type FeedbackEntry,
  type FeedbackSignal,
} from '../lib/ai/personalization'
import { fromLegacy } from './feedback'
import { entitlementFromSub } from '../lib/entitlement'

// --- Shared helpers --------------------------------------------------------

function parseJson(text: string): unknown {
  // Strip markdown code fences some models wrap JSON in despite response_format.
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  return JSON.parse(cleaned)
}

// Map a resolved photo (or none) onto the renderable cover; deterministic backstop.
function buildCover(topic: string, intent: ArticleImageIntent, photo: ResolvedCover | null): ArticleCoverData {
  return photo
    ? { imageUrl: photo.imageUrl, alt: photo.alt, attribution: photo.attribution, imageCategory: intent.imageCategory }
    : deterministicCover(topic, intent.imageCategory)
}

// Convex validator for ArticleImageIntent — the one piece of generation output the
// deferred-media step (finalizeArticleMedia) needs but the article doc doesn't
// store, so it rides along as a scheduler arg.
const imageIntentValidator = v.object({
  imageQuery: v.string(),
  wikipediaTitle: v.optional(v.string()),
  depictable: v.boolean(),
  imageCategory: v.union(
    v.literal('history'),
    v.literal('science'),
    v.literal('culture'),
    v.literal('ai'),
    v.literal('psychology'),
    v.literal('design'),
  ),
})

type SupportingMedia = {
  cover: ArticleCoverData
  sections: ParsedArticleOutput['sections']
  media: Awaited<ReturnType<typeof resolveInlineMedia>>['media']
  glossary: Awaited<ReturnType<typeof resolveGlossary>>
  callouts: Awaited<ReturnType<typeof extractCallouts>>
}

// Resolve all supporting media for a FINISHED article — cover photo, inline
// images, glossary previews, callouts. Each piece is independent of the others
// and best-effort (never throws into the article path), so they run in parallel.
// Extraction always uses the cheap writer model. Shared by the daily path
// (inline) and the preview/deep-dive paths (deferred via finalizeArticleMedia so
// the reader starts reading before media resolves).
async function resolveSupportingMedia(
  provider: ModelProvider,
  out: {
    title: string
    topic: string
    imageIntent: ArticleImageIntent
    sections: ParsedArticleOutput['sections']
  },
): Promise<SupportingMedia> {
  const model = MODEL_IDS.writer
  const [cover, anchors, glossaryTerms, callouts] = await Promise.all([
    resolveCover(out.imageIntent).then((photo) => buildCover(out.topic, out.imageIntent, photo)),
    extractImageEntities(provider, model, { title: out.title, sections: out.sections }),
    extractGlossaryTerms(provider, model, { title: out.title, sections: out.sections }),
    extractCallouts(provider, model, { title: out.title, sections: out.sections }),
  ])
  const [{ sections, media }, glossary] = await Promise.all([
    resolveInlineMedia(out.sections, anchors),
    resolveGlossary(glossaryTerms),
  ])
  return { cover, sections, media, glossary, callouts }
}

// Generate an article, validate it, and run the split judge. On invalid output
// or a failed judge, regenerate once and accept the better attempt. Returns the
// chosen output and total model cost (generation + judge, summed over attempts).
// One draw = generate a draft + split-judge it. Returns the validated draft with
// its judge verdict and the summed cost, or an `invalid` marker (with the cost
// still spent) when the draft didn't satisfy the contract.
type Draw =
  | { ok: true; data: ParsedArticleOutput; surprise: number; passed: boolean; costUsd: number }
  | { ok: false; errors: string[]; costUsd: number }

async function drawAndJudge(
  provider: ModelProvider,
  model: string,
  system: string,
  user: string,
): Promise<Draw> {
  const result = await provider.generate({
    model,
    system,
    user,
    jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
  })
  let parsed: ReturnType<typeof validateArticleOutput>
  try {
    parsed = validateArticleOutput(parseJson(result.text))
  } catch {
    parsed = { ok: false as const, errors: ['model did not return valid JSON'] }
  }
  if (!parsed.ok) return { ok: false, errors: parsed.errors, costUsd: result.costUsd }

  // Split judge on a cheap model (ideally a different family — future, once the
  // Anthropic adapter exists).
  const jp = buildJudgePrompt(parsed.data)
  const jres = await provider.generate({
    model: MODEL_IDS.judge,
    system: jp.system,
    user: jp.user,
    jsonSchema: { name: 'wonder_judge', schema: judgeJsonSchema() },
  })
  let judged: ReturnType<typeof validateJudge> | null
  try {
    judged = jres.text.trim() ? validateJudge(parseJson(jres.text)) : null
  } catch {
    judged = null
  }
  const surprise = judged?.ok ? judged.data.surpriseScore : 0
  const passed = !!(judged?.ok && judgePasses(judged.data))
  return { ok: true, data: parsed.data, surprise, passed, costUsd: result.costUsd + jres.costUsd }
}

// Prefer a passing draft, then higher surprise.
function better(a: { surprise: number; passed: boolean }, b: { surprise: number; passed: boolean }): boolean {
  return (a.passed && !b.passed) || (a.passed === b.passed && a.surprise > b.surprise)
}

async function generateAndJudge(
  provider: ModelProvider,
  model: string,
  system: string,
  user: string,
  samples: number = 1,
): Promise<{ out: ParsedArticleOutput; costUsd: number }> {
  //   samples=1 → generate→judge, regenerate once on a failed judge (or invalid
  //               draft), ship the best validated draft; early-exits on first
  //               pass. Cheap — dailies + deep-dives.
  //   samples>1 → best-of-N for high-stakes surfaces (preview). Eval shows best-of-2
  //               lifts passRate ~0.83→1.0 / surprise ~3.5→3.83. The N draws run in
  //               PARALLEL, so best-of-N costs ~2x tokens but ~1x wall-clock — the
  //               extra quality is no longer paid for in latency.
  if (samples <= 1) {
    let totalCost = 0
    let best: { data: ParsedArticleOutput; surprise: number; passed: boolean } | null = null
    let lastErrors: string[] = []
    // One draw plus a single spare for an invalid or judge-failing draft.
    for (let attempt = 0; attempt < 2 && !best?.passed; attempt += 1) {
      const d = await drawAndJudge(provider, model, system, user)
      totalCost += d.costUsd
      if (!d.ok) {
        lastErrors = d.errors
        continue
      }
      if (!best || better(d, best)) best = { data: d.data, surprise: d.surprise, passed: d.passed }
      if (d.passed) return { out: d.data, costUsd: totalCost } // ship first pass
    }
    if (!best) throw new Error(`Article generation failed validation after retry: ${lastErrors.join('; ')}`)
    if (!best.passed) {
      console.warn(`generateAndJudge: judge not passed (model ${model}, samples ${samples}); shipping best`)
    }
    return { out: best.data, costUsd: totalCost }
  }

  // Best-of-N: fire `samples` draws concurrently and keep the best by (passed, surprise).
  const draws = await Promise.all(
    Array.from({ length: samples }, () => drawAndJudge(provider, model, system, user)),
  )
  let totalCost = draws.reduce((c, d) => c + d.costUsd, 0)
  let best: { data: ParsedArticleOutput; surprise: number; passed: boolean } | null = null
  let lastErrors: string[] = []
  for (const d of draws) {
    if (!d.ok) {
      lastErrors = d.errors
      continue
    }
    if (!best || better(d, best)) best = { data: d.data, surprise: d.surprise, passed: d.passed }
  }
  // All N drafts were invalid — one sequential spare before giving up.
  if (!best) {
    const spare = await drawAndJudge(provider, model, system, user)
    totalCost += spare.costUsd
    if (spare.ok) best = { data: spare.data, surprise: spare.surprise, passed: spare.passed }
    else lastErrors = spare.errors
  }
  if (!best) throw new Error(`Article generation failed validation after retry: ${lastErrors.join('; ')}`)
  // Reached when the judge never passed. Ship the best validated draft and log it
  // (the §9 monitoring signal — judge pass-rate is a quality metric the eval
  // optimizes, not a reason to error the user).
  if (!best.passed) {
    console.warn(`generateAndJudge: judge not passed (model ${model}, samples ${samples}); shipping best`)
  }
  return { out: best.data, costUsd: totalCost }
}

// --- Topic router (architecture chosen per topic; see convex/arch.ts evidence) --
// The bake-off (pairwise editor judge, denoised over trials) showed no single
// architecture wins everywhere: a draft→critique→revise EDITING loop wins on
// STORY/study topics (history, a famous experiment, a movement), while a clean
// single-pass explainer wins on CONCEPT/mechanism topics (how X works), where the
// critique loop pads a clean explanation into generic filler. So we route.

const classifyJsonSchema = {
  type: 'object',
  properties: { kind: { type: 'string', enum: ['story', 'concept'] } },
  required: ['kind'],
  additionalProperties: false,
} as const

async function classifyTopic(provider: ModelProvider, topic: string): Promise<{ kind: 'story' | 'concept'; costUsd: number }> {
  const res = await provider.generate({
    model: MODEL_IDS.writer, // one cheap call
    system: [
      'Decide what kind of article would be BEST for this topic.',
      '"story": driven by specific people, places, dates, events, or examples — history, a movement, an origin. ALSO any theory/effect/phenomenon with a famous origin study, experiment, or discovery (the study itself IS the best article).',
      '"concept": ONLY a pure mechanism or algorithm with no human story — how a machine/process works step by step (how transformers work, how CRISPR cuts DNA). A crisp first-principles explanation makes it great; editing/reporting fragments it.',
      'When in doubt, prefer "story" — concrete beats abstract.',
      'Return ONLY the JSON the schema asks for.',
    ].join('\n'),
    user: `Topic: ${topic}`,
    jsonSchema: { name: 'classify', schema: classifyJsonSchema as unknown as Record<string, unknown> },
  })
  try {
    const d = parseJson(res.text) as { kind?: string }
    return { kind: d.kind === 'concept' ? 'concept' : 'story', costUsd: res.costUsd }
  } catch {
    return { kind: 'story', costUsd: res.costUsd } // default to the editing path
  }
}

// STORY architecture: structured draft → ruthless line-edit → rewrite → package.
// Knowledge-only — the bake-off showed the EDITING (not retrieval) is the lever.
async function critiqueReviseGenerate(
  provider: ModelProvider,
  model: string,
  system: string,
  user: string,
): Promise<{ out: ParsedArticleOutput; costUsd: number }> {
  let cost = 0
  const draft = await provider.generate({
    model,
    system: [
      system,
      '',
      'Draft a short feature to a deliberate STRUCTURE: LEDE (a concrete hook — never a definition or "Have you ever wondered") → NUT GRAF (the stakes / why it surprises) → BODY (2-3 beats that ESCALATE, each anchored in a specific detail) → KICKER (a final line that lands). Honor the required angle and reader context above. Confident, specific, human voice — no clichés or hedging. Rely on well-established knowledge; do not invent specifics. Return flowing prose, NOT JSON.',
    ].join('\n'),
    user,
  })
  cost += draft.costUsd

  const crit = await provider.generate({
    model,
    system:
      'You are a ruthless magazine editor. Critique this draft against: specificity (concrete vs vague), structure (real lede + escalation + kicker), insight (non-obvious vs overview), voice (fresh vs AI boilerplate), and generic-AI tells. Be specific and harsh — list the concrete changes that would make it genuinely great. Return plain notes.',
    user: draft.text,
  })
  cost += crit.costUsd

  const revised = await provider.generate({
    model,
    system:
      'Rewrite the draft applying every critique note. Sharpen the lede, make every claim concrete, tighten, and land the kicker. Kill all clichés and hedging. Return ONLY the revised article prose (no commentary, no JSON).',
    user: `DRAFT:\n${draft.text}\n\nCRITIQUE:\n${crit.text}`,
  })
  cost += revised.costUsd

  const packageSystem = [
    system,
    '',
    'Package the FINISHED article below into the required JSON. Preserve its wording, structure, and voice — do not blandify it. TITLE: a sharp, specific, angle-driven headline that captures the surprise, never a generic topic label. Fill every required field. Return ONLY the JSON.',
  ].join('\n')
  const packageUser = `${user}\n\nFinished article:\n${revised.text}`
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const pkg = await provider.generate({
      model,
      system: packageSystem,
      user: packageUser,
      jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
    })
    cost += pkg.costUsd
    try {
      const parsed = validateArticleOutput(parseJson(pkg.text))
      if (parsed.ok) return { out: parsed.data, costUsd: cost }
    } catch {
      /* re-package once */
    }
  }
  throw new Error('critique-revise failed to package a valid article')
}

// Length floor: the structured prompt targets ~1000 words, but a writer model
// (esp. mini) occasionally degenerates into a stub. Anything under this is a
// failed generation worth one retry.
const FLOOR_WORDS = 600
const FLOOR_SECTIONS = 3

function articleWords(out: ParsedArticleOutput): number {
  return out.sections.reduce(
    (n, s) => n + s.body.trim().split(/\s+/).filter(Boolean).length,
    0,
  )
}

function tooThin(out: ParsedArticleOutput): boolean {
  return out.sections.length < FLOOR_SECTIONS || articleWords(out) < FLOOR_WORDS
}

// Route a topic to the architecture that fits it, then generate (one pass).
async function generateRoutedOnce(
  provider: ModelProvider,
  model: string,
  system: string,
  topic: string,
  user: string,
  samples: number = 1,
): Promise<{ out: ParsedArticleOutput; costUsd: number; route: 'story' | 'concept' }> {
  const c = await classifyTopic(provider, topic)
  if (c.kind === 'story') {
    try {
      const r = await critiqueReviseGenerate(provider, model, system, user)
      return { out: r.out, costUsd: r.costUsd + c.costUsd, route: 'story' }
    } catch (err) {
      // critique-revise's packaging can fail; never error the caller (esp. the
      // conversion preview) — fall back to the best-effort single-pass path.
      console.warn(`generateRouted: critique-revise failed, falling back to single-pass: ${String(err)}`)
      const r = await generateAndJudge(provider, model, system, user, samples)
      return { out: r.out, costUsd: r.costUsd + c.costUsd, route: 'concept' }
    }
  }
  const r = await generateAndJudge(provider, model, system, user, samples)
  return { out: r.out, costUsd: r.costUsd + c.costUsd, route: 'concept' }
}

// Generate with a length floor: if the first article comes back thin (a model
// degeneration, not the intended output), regenerate once and keep the meatier
// of the two. Costs a second pass only on the rare miss; never errors the caller.
export async function generateRouted(
  provider: ModelProvider,
  model: string,
  system: string,
  topic: string,
  user: string,
  samples: number = 1,
): Promise<{ out: ParsedArticleOutput; costUsd: number; route: 'story' | 'concept' }> {
  const first = await generateRoutedOnce(provider, model, system, topic, user, samples)
  if (!tooThin(first.out)) return first
  console.warn(
    `generateRouted: thin article (${articleWords(first.out)}w, ${first.out.sections.length} sec) — retrying once`,
  )
  try {
    const second = await generateRoutedOnce(provider, model, system, topic, user, samples)
    const keep = articleWords(second.out) > articleWords(first.out) ? second : first
    return { ...keep, costUsd: first.costUsd + second.costUsd }
  } catch {
    return first // retry failed — ship the first rather than error the caller
  }
}

// Fast preview path: ONE single-pass generation (no critique-revise router), so
// the conversion-critical preview lands in ~18-20s instead of ~45s. Uses the
// `arc` single-pass prompt (bakes the dramatic arc + self-edit into the prompt)
// and parallel best-of-N to recover quality at ~no extra wall-clock. Guards the
// single-pass failure mode — a thin/underdeveloped draft — with one regenerate.
// Eval (12 broad topics): arc single-pass ~3.82 holistic composite, ~8% thin
// (vs critique-revise ~4.11 / 0% thin at ~45s) — the speed/quality trade we chose.
async function generateSinglePassPreview(
  provider: ModelProvider,
  model: string,
  system: string,
  user: string,
  samples: number,
): Promise<{ out: ParsedArticleOutput; costUsd: number }> {
  const first = await generateAndJudge(provider, model, system, user, samples)
  if (!tooThin(first.out)) return first
  console.warn(
    `generateSinglePassPreview: thin article (${articleWords(first.out)}w, ${first.out.sections.length} sec) — retrying once`,
  )
  try {
    const second = await generateAndJudge(provider, model, system, user, samples)
    const keep = articleWords(second.out) > articleWords(first.out) ? second.out : first.out
    return { out: keep, costUsd: first.costUsd + second.costUsd }
  } catch {
    return first
  }
}

const SLOT_GUIDANCE: Record<Slot, string> = {
  direct: 'squarely within their stated interests',
  adjacent: 'one surprising step away from their interests — a connection they would not have made',
  wild: 'a wildcard from a distant domain that is still genuinely fascinating',
}

/**
 * Persist a generated article. Internal/trusted boundary — the calling action
 * has already validated the payload with the zod contract (output-schema.ts).
 */
export const storeArticle = internalMutation({
  args: {
    content: articleContent,
    userId: v.optional(v.id('users')),
    createdAt: v.number(),
    // True when the article went through the Chain-of-Verification pass (daily +
    // deep-dive paths); absent for the real-time preview path.
    verified: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<Id<'articles'>> => {
    return await ctx.db.insert('articles', {
      ...args.content,
      userId: args.userId,
      createdAt: args.createdAt,
      ...(args.verified !== undefined ? { verified: args.verified } : {}),
    })
  },
})

/** Title/topic/sections of an article, for the deferred-media finalize step. */
export const articleForMedia = internalQuery({
  args: { articleId: v.id('articles') },
  handler: async (
    ctx,
    args,
  ): Promise<{ title: string; topic: string; sections: ParsedArticleOutput['sections'] } | null> => {
    const a = await ctx.db.get('articles', args.articleId)
    if (!a) return null
    return { title: a.title, topic: a.topic, sections: a.sections }
  },
})

/** Patch the supporting-media fields the finalize step resolves after persist. */
export const patchArticleMedia = internalMutation({
  args: {
    articleId: v.id('articles'),
    cover: v.optional(articleCover),
    sections: articleSections,
    media: v.optional(articleMedia),
    glossary: v.optional(articleGlossary),
    callouts: v.optional(articleCallouts),
  },
  handler: async (ctx, args): Promise<void> => {
    const { articleId, ...patch } = args
    await ctx.db.patch('articles', articleId, patch)
  },
})

/**
 * Resolve supporting media for an already-persisted article and patch it in.
 * Scheduled (runAfter 0) by the user-facing preview + deep-dive paths so the
 * reader can start reading the prose immediately while the cover photo, inline
 * images, glossary previews, and callouts stream in reactively. Best-effort: any
 * failure leaves the article with its deterministic cover and clean prose.
 */
export const finalizeArticleMedia = internalAction({
  args: { articleId: v.id('articles'), imageIntent: imageIntentValidator },
  handler: async (ctx, args): Promise<void> => {
    const a = await ctx.runQuery(internal.generation.articleForMedia, { articleId: args.articleId })
    if (!a) return
    try {
      const { cover, sections, media, glossary, callouts } = await resolveSupportingMedia(
        createOpenAIProvider(),
        { title: a.title, topic: a.topic, imageIntent: args.imageIntent, sections: a.sections },
      )
      await ctx.runMutation(internal.generation.patchArticleMedia, {
        articleId: args.articleId,
        cover,
        sections,
        media,
        glossary,
        callouts,
      })
    } catch (err) {
      console.warn(`finalizeArticleMedia: media resolution failed for ${args.articleId}: ${String(err)}`)
    }
  },
})

/**
 * Preview generation (CAC path, architecture doc §4): real-time strong model,
 * always-grounded, full structured output. Public action invoked from the
 * landing route. Writes an anonymous (userId-less) `source: 'preview'` article.
 *
 * Path: defaults to the FAST single-pass generator (PREVIEW_MODE) — one `arc` pass
 * + parallel best-of-N (WONDER_PREVIEW_SAMPLES) with an anti-thin guard, landing in
 * ~18-20s (holistic composite ~3.82 / ~8% thin on a 12-topic eval). Set
 * WONDER_PREVIEW_MODE=routed to restore the ~45s critique-revise router (composite
 * ~4.11 / 0% thin) — too slow at the conversion seam, kept as an env-revertible fallback.
 *
 * Records a `previewSessions` row (when an anonymousId is present) so the Seam
 * can claim the wonder into the account the visitor later creates.
 * NOT yet wired: R2 cover rehosting.
 */
// Quality/latency lever for the preview only (dailies + deep-dives stay single-shot).
const PREVIEW_SAMPLES = Math.max(1, Math.min(5, Math.floor(Number(process.env.WONDER_PREVIEW_SAMPLES ?? 2)) || 1))

// Preview generation path (conversion latency lever):
//   'single_pass' (default) — fast: one `arc` single-pass + parallel best-of-N,
//     ~18-20s, holistic composite ~3.82 / ~8% thin (eval, 12 broad topics).
//   'routed' — the critique-revise router, ~45s, composite ~4.11 / 0% thin.
// Env-revertible (WONDER_PREVIEW_MODE=routed) so we can A/B or roll back without a
// code deploy. The slower routed path still serves dailies + deep-dives unchanged.
const PREVIEW_MODE: 'single_pass' | 'routed' =
  process.env.WONDER_PREVIEW_MODE === 'routed' ? 'routed' : 'single_pass'

export const generatePreview = action({
  args: {
    originalPrompt: v.string(),
    interests: v.optional(v.array(v.string())),
    // Client-generated stable id (localStorage) — keys the free-taste rate limit.
    anonymousId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ articleId: Id<'articles'> }> => {
    // Rate limit BEFORE any paid work. This endpoint is public + unauthenticated
    // and each call costs real money, so guard against denial-of-wallet. Check the
    // per-bucket limit FIRST so an already-exhausted bucket never consumes a global
    // token (and so an idless attacker can't drain the global ceiling and DoS real
    // users — unkeyed callers are bounded by their own pool first).
    if (args.anonymousId) {
      const deviceLimit = await rateLimiter.limit(ctx, 'previewPerDevice', { key: args.anonymousId })
      if (!deviceLimit.ok) {
        throw new Error("You've used your free previews — sign up to keep exploring.")
      }
    } else {
      const unkeyedLimit = await rateLimiter.limit(ctx, 'previewUnkeyed')
      if (!unkeyedLimit.ok) {
        throw new Error('Wonder is at capacity right now — please try again in a little while.')
      }
    }
    // Global spend ceiling across all traffic (the catastrophic-abuse backstop).
    const globalLimit = await rateLimiter.limit(ctx, 'previewGlobal')
    if (!globalLimit.ok) {
      throw new Error('Wonder is at capacity right now — please try again in a little while.')
    }

    // Bound public input: cap length (cost/abuse) and trim the interest list.
    const prompt = args.originalPrompt.trim()
    if (!prompt) throw new Error('Prompt is empty')
    if (prompt.length > 500) throw new Error('Prompt too long (max 500 characters)')
    const interests = (args.interests ?? []).slice(0, 12).map((s) => s.slice(0, 80))

    // 1. Generate knowledge-only — the preview is NOT topic-grounded.
    // Four eval experiments agree that composing FROM a topic-level source pack
    // SUPPRESSES surprise (Wikipedia 3.0, Exa web 2.83 — vs 3.5 knowledge-only):
    // top results for a broad topic are median content that anchors the model off
    // its more surprising knowledge-driven angle. Even the 2-hop angle-targeted
    // flow only TIES knowledge-only (3.17) at 2x cost. Grounding is an accuracy
    // lever, not a surprise one — so the conversion-critical preview optimizes
    // surprise (best-of-N + the judge's correctness gates guard against bad facts).
    // Daily + deep-dive DO ground (angle-targeted) where ongoing accuracy matters.
    const provider = createOpenAIProvider()
    const user = [
      `The reader wants to learn about: ${prompt}`,
      interests.length ? `Their interests: ${interests.join(', ')}` : '',
      'Find a genuinely surprising, specific, non-obvious angle grounded in a concrete detail. Rely on well-established knowledge; do not invent specifics.',
    ]
      .filter(Boolean)
      .join('\n')

    // 3. Generate + validate + split-judge (regenerate once on a failed judge,
    // then ship the BEST validated attempt — never ERROR the user. Erroring the
    // conversion moment is worse than a good-not-perfect preview; judge pass-rate
    // is tracked as a quality metric and improved via the eval, not by blocking.
    // Fast path by default: a single `arc` pass + parallel best-of-N lands the
    // conversion-critical preview in ~18-20s. WONDER_PREVIEW_MODE=routed restores
    // the ~45s critique-revise router (higher composite, but too slow at the seam).
    const { out, costUsd } =
      PREVIEW_MODE === 'routed'
        ? await generateRouted(provider, MODEL_IDS.strong, buildSystemPrefix(), prompt, user, PREVIEW_SAMPLES)
        : await generateSinglePassPreview(
            provider,
            MODEL_IDS.strong,
            buildSinglePassSystemPrefix('arc'),
            user,
            PREVIEW_SAMPLES,
          )

    // 4. Persist immediately with a deterministic cover + clean prose so the
    // reader reveals the moment the article is written. Supporting media (cover
    // photo, inline images, glossary previews, callouts) is the slowest stage and
    // none of it gates reading, so it resolves in a scheduled follow-up
    // (finalizeArticleMedia) that patches the doc and streams in reactively —
    // shaving the whole media phase off the conversion-critical wait.
    const articleId: Id<'articles'> = await ctx.runMutation(internal.generation.storeArticle, {
      content: {
        source: 'preview',
        title: out.title,
        subtitle: out.subtitle,
        angle: out.angle,
        topic: out.topic,
        tags: out.tags,
        readingTimeMinutes: out.readingTimeMinutes,
        cover: buildCover(out.topic, out.imageIntent, null),
        sections: out.sections,
        visual: out.visual,
        takeaways: out.takeaways,
        conversationSpark: out.conversationSpark,
        threads: out.threads,
        sourceDetail: out.sourceDetail,
        contested: out.contested,
        generationModel: MODEL_IDS.strong,
        generationCostEstimate: costUsd,
        promptVersion: PROMPT_VERSION,
      },
      createdAt: Date.now(),
    })
    await ctx.scheduler.runAfter(0, internal.generation.finalizeArticleMedia, {
      articleId,
      imageIntent: out.imageIntent,
    })

    // Link this preview to its device so the Seam can claim it (re-own the
    // article + seed interests) when the visitor creates an account. Only when
    // we have a stable anonymousId — without one there's no key to claim by.
    if (args.anonymousId) {
      await ctx.runMutation(internal.previewSessions.recordSession, {
        anonymousId: args.anonymousId,
        originalPrompt: prompt,
        selectedInterests: interests,
        generatedArticleId: articleId,
      })
    }

    return { articleId }
  },
})

// --- Daily path (COGS, architecture doc §4/§6) -----------------------------

type DailyContext = {
  profile: Doc<'learningProfiles'> | null
  recentSlots: Slot[]
  recentEmbeddings: number[][]
  factsTold: string[]
  historyCount: number
  feedback: FeedbackSignal
}

/** Read a user's profile + trailing history for the daily ledger + novelty dedup. */
export const dailyContext = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, args): Promise<DailyContext> => {
    const profile = await ctx.db
      .query('learningProfiles')
      .withIndex('by_userId', (q) => q.eq('userId', args.userId))
      .unique()
    // Trailing window for the ledger + novelty dedup. Convex has no projection,
    // so this reads full article docs (incl. embedding arrays); capped at 40 to
    // stay well under the per-transaction read budget.
    // TODO(perf): move dedup vectors to a dedicated lightweight table so the
    // window isn't bounded by article-document size (review §6).
    const recent = await ctx.db
      .query('articles')
      .withIndex('by_userId_and_createdAt', (q) => q.eq('userId', args.userId))
      .order('desc')
      .take(40)
    const recentSlots = recent
      .map((a) => a.slot)
      .filter((s): s is Slot => s === 'direct' || s === 'adjacent' || s === 'wild')
    const recentEmbeddings = recent
      .map((a) => a.embedding)
      .filter((e): e is number[] => Array.isArray(e))
    const factsTold = recent.flatMap((a) => a.takeaways).map(normalizeFact)

    // Feedback → next-article levers. Join recent feedback to the loaded article
    // window for tags/topic (no extra reads); legacy rows map via fromLegacy.
    const byId = new Map(recent.map((a) => [a._id, a]))
    const feedbackRows = await ctx.db
      .query('feedback')
      .withIndex('by_userId_and_articleId', (q) => q.eq('userId', args.userId))
      .take(60)
    const entries: FeedbackEntry[] = []
    for (const f of feedbackRows) {
      const article = byId.get(f.articleId)
      if (!article) continue
      const state = fromLegacy(f)
      if (!state) continue
      entries.push({
        reaction: state.reaction,
        reason: state.reason,
        tags: article.tags,
        topic: article.topic,
      })
    }
    const feedback = deriveFeedbackSignal(entries)

    return {
      profile,
      recentSlots,
      recentEmbeddings,
      factsTold,
      historyCount: recent.length,
      feedback,
    }
  },
})

/**
 * Generate one daily article for a user (architecture doc §4 daily path).
 * Real-time for now — moves to the overnight Batch cron in Phase 4.
 * NOT yet wired: NLI factcheck, best-of-N, "facts told" gate, R2.
 */
export const runDailyForUser = internalAction({
  args: { userId: v.id('users') },
  handler: async (ctx, args): Promise<{ articleId: Id<'articles'> } | null> => {
    const data: DailyContext = await ctx.runQuery(internal.generation.dailyContext, { userId: args.userId })
    const profile = data.profile
    if (!profile) return null // no learning profile yet — nothing to generate

    const provider = createOpenAIProvider()

    // 1. Ledger picks the under-served slot for this user's curiosity mode.
    const slot = selectSlot({
      recentSlots: data.recentSlots,
      mode: profile.curiosityMode,
      historyCount: data.historyCount,
    })

    // 2. Phase-1: propose candidate topics+angles for that slot. Recent feedback
    // biases the proposal: lean into loved veins, steer off rejected ones, and
    // push novelty when angles have felt obvious.
    const fb = data.feedback
    const candPrompt = [
      `Reader interests: ${profile.interests.join(', ') || '(none given)'}`,
      profile.avoidTopics.length ? `Avoid these topics: ${profile.avoidTopics.join(', ')}` : '',
      fb.lovedTopics.length
        ? `They recently loved: ${fb.lovedTopics.join(', ')} — find fresh, non-repeating angles in these veins.`
        : '',
      fb.dislikedTopics.length
        ? `They weren't interested in: ${fb.dislikedTopics.join(', ')} — steer away from these.`
        : '',
      fb.boringAngle
        ? 'Recent angles felt obvious to them — push for a genuinely surprising, non-median angle.'
        : '',
      `Propose 4 candidate articles for the "${slot}" slot — ${SLOT_GUIDANCE[slot]}.`,
      'For each: a specific topic, a NON-obvious angle, and the concrete detail that sparked it. Flag factSensitive (needs current facts/numbers) and contested.',
    ]
      .filter(Boolean)
      .join('\n')
    const candRes = await provider.generate({
      model: MODEL_IDS.writer,
      system: buildSystemPrefix(),
      user: candPrompt,
      jsonSchema: { name: 'wonder_candidates', schema: topicCandidatesJsonSchema() },
    })
    if (!candRes.text.trim()) throw new Error('Empty candidates response')
    let candParsed: ReturnType<typeof validateTopicCandidates>
    try {
      candParsed = validateTopicCandidates(parseJson(candRes.text))
    } catch {
      candParsed = { ok: false as const, errors: ['candidates model did not return valid JSON'] }
    }
    if (!candParsed.ok) throw new Error(`Invalid candidates: ${candParsed.errors.join('; ')}`)

    // 3. Novelty: embed each candidate, reject those too similar to recent history.
    const { embeddings: candEmbeds, costUsd: candEmbedCost } = await provider.embed(
      candParsed.data.candidates.map((c) => `${c.topic} — ${c.angle}`),
    )
    if (candEmbeds.length !== candParsed.data.candidates.length) {
      // A short embed response would leave candidates without vectors, and isNovel
      // treats vector-less candidates as novel — silently disabling the dedup gate.
      throw new Error(
        `Embedding count mismatch (${candEmbeds.length} vs ${candParsed.data.candidates.length})`,
      )
    }
    const candidates: TopicCandidate[] = candParsed.data.candidates.map((c, i) => ({
      topic: c.topic,
      slot,
      angle: c.angle,
      sourceDetail: c.sourceDetail,
      factSensitive: c.factSensitive,
      contested: c.contested,
      embedding: candEmbeds[i],
    }))
    // selectCandidate guarantees a pick whenever any candidate exists: a novel
    // one if available, else the most-novel — the daily must never silently skip
    // (a blank day breaks the reader's streak). It returns undefined ONLY when
    // the model produced zero candidates, which is a generation failure: throw so
    // the daily-retry path (dailyCron.ensureDailyArticle) regenerates rather than
    // forfeiting the day.
    const chosen = selectCandidate(candidates, slot, data.recentEmbeddings)
    if (!chosen) throw new Error('Topic generation produced no candidates')

    // 4. Generate via the topic router (knowledge-only). The bake-off showed
    // per-article grounding doesn't lift quality — the win is editorial process,
    // routed per topic (story → critique-revise, concept → single-pass). Freshness
    // grounding for genuinely time-sensitive topics is a separate future addition.
    // Modulo rotation is sufficient at one-article-per-day cadence (no consecutive
    // repeats). pickOpenerArchetype (recency-window based) takes over once per-
    // article archetypes are persisted.
    const opener = OPENER_ARCHETYPES[data.historyCount % OPENER_ARCHETYPES.length]
    const user = buildUserMessage({
      input: {
        interests: profile.interests,
        avoidTopics: profile.avoidTopics,
        // Per-generation depth: base preference nudged by recent too-basic/
        // too-dense feedback (their stored setting is left untouched).
        depthPreference: adjustDepth(profile.depthPreference, fb.depthNudge),
      },
      topic: chosen.topic,
      angle: chosen.angle,
      sourceDetail: chosen.sourceDetail,
      sources: [],
      openerArchetype: opener,
      contested: chosen.contested,
    })
    const gen = await generateRouted(provider, MODEL_IDS.writer, buildSystemPrefix(), chosen.topic, user, 1)
    // Chain-of-Verification: independently fact-check the article's claims and
    // revise. Daily path only (latency-free overnight); best-effort, never throws.
    const vr = await verifyAndRevise(provider, MODEL_IDS.writer, gen.out)
    const out = vr.out
    const genCost = gen.costUsd + vr.costUsd

    // 6. Supporting media + dedup embedding. The daily path runs overnight (no
    // reader waiting), so media resolves inline here rather than via the deferred
    // finalize step the user-facing preview/deep-dive paths use.
    const { cover, sections: bodySections, media, glossary, callouts } = await resolveSupportingMedia(
      provider,
      { title: out.title, topic: out.topic, imageIntent: out.imageIntent, sections: out.sections },
    )
    const { embeddings: finalEmbeds, costUsd: finalEmbedCost } = await provider.embed([
      `${out.title} — ${out.angle}`,
    ])
    const embedding = finalEmbeds[0]
    if (!embedding) {
      // Persisting without an embedding would make this article permanently
      // invisible to future novelty dedup — fail instead.
      throw new Error('Failed to embed final article — aborting persist')
    }

    // 7. Persist.
    const articleId: Id<'articles'> = await ctx.runMutation(internal.generation.storeArticle, {
      content: {
        source: 'daily',
        slot,
        title: out.title,
        subtitle: out.subtitle,
        angle: out.angle,
        topic: out.topic,
        tags: out.tags,
        readingTimeMinutes: out.readingTimeMinutes,
        cover,
        sections: bodySections,
        visual: out.visual,
        media,
        glossary,
        callouts,
        takeaways: out.takeaways,
        conversationSpark: out.conversationSpark,
        threads: out.threads,
        sourceDetail: out.sourceDetail,
        factSensitive: chosen.factSensitive,
        contested: out.contested,
        generationModel: MODEL_IDS.writer,
        generationCostEstimate: candRes.costUsd + genCost + candEmbedCost + finalEmbedCost,
        promptVersion: PROMPT_VERSION,
        embedding,
      },
      userId: args.userId,
      createdAt: Date.now(),
      verified: vr.verified,
    })

    // Track generation server-side here so BOTH the on-demand button and the
    // scheduled daily cron are covered with one emit, keyed to the Clerk person.
    const clerkUserId = await ctx.runQuery(internal.users.clerkIdFor, {
      userId: args.userId,
    })
    if (clerkUserId) {
      await captureServer({
        distinctId: clerkUserId,
        event: 'daily_article_generated',
        properties: { article_id: articleId, slot },
      })
    }

    return { articleId }
  },
})

// --- Deep-dive / rabbit-hole path (paid hook, monetization doc §3) ---------

const DAY_MS = 24 * 60 * 60 * 1000
// Pulls per rolling 30 days (paid). Per-tier caps (trial 5 / paid 20) come with
// the subscription lane.
const DEEP_DIVE_QUOTA = 20

/** Acting user + parent article + recent deep-dive count, for the quota gate. */
export const deepDiveContext = internalQuery({
  args: { parentArticleId: v.id('articles'), sinceMs: v.number() },
  handler: async (
    ctx,
    args,
  ): Promise<{ userId: Id<'users'>; parent: Doc<'articles'>; recentDeepDiveCount: number } | null> => {
    // Auth-scoped: getCurrentUser returns the verified Clerk user or null. The
    // parent must belong to the caller (ownership check below) — no cross-user reads.
    const user = await getCurrentUser(ctx)
    if (!user) return null
    const parent = await ctx.db.get('articles', args.parentArticleId)
    if (!parent || parent.userId !== user._id) return null // not found / not theirs
    // Count ONLY this user's deep-dives in the window via a scoped index (not a
    // diluted slice of all articles). Bounded to quota+1 — enough to detect the cap.
    const recentDeepDives = await ctx.db
      .query('articles')
      .withIndex('by_userId_and_source_and_createdAt', (q) =>
        q.eq('userId', user._id).eq('source', 'deep_dive').gte('createdAt', args.sinceMs),
      )
      .take(DEEP_DIVE_QUOTA + 1)
    return { userId: user._id, parent, recentDeepDiveCount: recentDeepDives.length }
  },
})

/**
 * Deep-dive generation (paid "go deeper", monetization doc §3): an on-demand,
 * quota-metered expansion of one thread from a parent article. Public action
 * called from the article page; resolves the user server-side and only allows
 * deep-diving the caller's own articles. Writes a `source: 'deep_dive'` article
 * linked to its parent. NOT yet wired: per-tier quota, R2 cover.
 */
export const generateDeepDive = action({
  args: { parentArticleId: v.id('articles'), threadIndex: v.number() },
  handler: async (ctx, args): Promise<{ articleId: Id<'articles'> }> => {
    if (!Number.isInteger(args.threadIndex) || args.threadIndex < 0) {
      throw new Error('threadIndex must be a non-negative integer')
    }
    const sinceMs = Date.now() - 30 * DAY_MS
    const context: { userId: Id<'users'>; parent: Doc<'articles'>; recentDeepDiveCount: number } | null =
      await ctx.runQuery(internal.generation.deepDiveContext, {
        parentArticleId: args.parentArticleId,
        sinceMs,
      })
    // Opaque message — don't distinguish "missing" from "not yours" (ownership oracle).
    if (!context) throw new Error('Article not found')
    // Entitlement gate (added by the trial lane): block expired users and cap the
    // rabbit-hole quota by tier (trial 5 / paid 20). Server-side so a direct
    // action call can't bypass the client paywall.
    const sub = await ctx.runQuery(internal.subscriptions.forUser, { userId: context.userId })
    const entitlement = entitlementFromSub(sub, Date.now())
    if (entitlement.state === 'expired') {
      throw new Error('Your free trial has ended — subscribe to keep generating.')
    }
    if (context.recentDeepDiveCount >= entitlement.rabbitHoleQuota) {
      throw new Error('You’ve used all your go-deeper pulls — subscribe for more.')
    }
    const thread = context.parent.threads?.[args.threadIndex]
    if (!thread) throw new Error('Invalid thread')

    const provider = createOpenAIProvider()

    // Knowledge-only, routed per topic (the bake-off lever is editorial process,
    // not retrieval). Classify on the thread the reader actually pulled.
    const user = [
      `Parent article: "${context.parent.title}" — ${context.parent.subtitle}`,
      `The reader tapped "go deeper" on: ${thread.label}`,
      `Focus specifically on: ${thread.seedPrompt}`,
      'Write a focused ~400-600 word expansion on exactly this thread — assume they read the parent. Rely on well-established knowledge; do not invent specifics.',
    ].join('\n')

    const gen = await generateRouted(provider, MODEL_IDS.writer, buildSystemPrefix(), thread.label, user, 1)
    // Chain-of-Verification on the deep-dive too (best-effort, never throws).
    const vr = await verifyAndRevise(provider, MODEL_IDS.writer, gen.out)
    const out = vr.out
    const costUsd = gen.costUsd + vr.costUsd

    // Persist immediately with a deterministic cover + clean prose, then resolve
    // supporting media in a scheduled follow-up that patches the doc — same
    // deferred-media pattern as the preview, so the reader sees the expansion the
    // moment it's written instead of waiting on photo/glossary lookups.
    const articleId: Id<'articles'> = await ctx.runMutation(internal.generation.storeArticle, {
      content: {
        source: 'deep_dive',
        parentArticleId: args.parentArticleId,
        title: out.title,
        subtitle: out.subtitle,
        angle: out.angle,
        topic: out.topic,
        tags: out.tags,
        readingTimeMinutes: out.readingTimeMinutes,
        cover: buildCover(out.topic, out.imageIntent, null),
        sections: out.sections,
        visual: out.visual,
        takeaways: out.takeaways,
        conversationSpark: out.conversationSpark,
        threads: out.threads,
        sourceDetail: out.sourceDetail,
        contested: out.contested,
        generationModel: MODEL_IDS.writer,
        generationCostEstimate: costUsd,
        promptVersion: PROMPT_VERSION,
      },
      userId: context.userId,
      createdAt: Date.now(),
      verified: vr.verified,
    })
    await ctx.scheduler.runAfter(0, internal.generation.finalizeArticleMedia, {
      articleId,
      imageIntent: out.imageIntent,
    })

    return { articleId }
  },
})
