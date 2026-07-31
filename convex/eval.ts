import { v } from 'convex/values'
import { internalAction } from './_generated/server'
import { providerForModel, MODEL_IDS } from '../lib/ai/model'
import { buildSystemPrefix, buildSinglePassSystemPrefix, type SinglePassVariant } from '../lib/ai/prompt'
import { articleOutputJsonSchema, validateArticleOutput } from '../lib/ai/output-schema'
import { buildJudgePrompt, judgeJsonSchema, judgePasses, validateJudge } from '../lib/ai/judge'
import {
  buildQualityPrompt,
  qualityJsonSchema,
  validateQuality,
  compositeQuality,
  lengthMetrics,
  type QualityResult,
  type LengthMetrics,
} from '../lib/ai/quality-judge'
import { gatherSourcePack } from '../lib/ai/grounding'
import { generateRouted } from './generation'

// The eval uses a RELIABLE fixed judge for stable measurement (the production
// judge is a cheap soft-gate — too noisy on binary gates to compare strategies).
// Overridable via WONDER_EVAL_JUDGE; ideally a different family than candidates.
const EVAL_JUDGE = process.env.WONDER_EVAL_JUDGE ?? 'gpt-5.4'

// Factual-accuracy metric (the axis the surprise judge can't see). A capable model
// scrutinizes the article's specific claims and scores reliability 1-5. This is what
// would justify grounding despite its surprise cost — if knowledge-only hallucinates.
const FACTCHECK_MODEL = process.env.WONDER_EVAL_FACTCHECK ?? 'gpt-5.4'

function factcheckJsonSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      reliability: { type: 'integer', minimum: 1, maximum: 5 },
      suspectClaims: { type: 'array', items: { type: 'string' } },
    },
    required: ['reliability', 'suspectClaims'],
    additionalProperties: false,
  }
}

function buildFactcheckPrompt(article: { title: string; sections: Array<{ heading?: string; body: string }> }): {
  system: string
  user: string
} {
  const system = [
    'You are a meticulous fact-checker scoring one short article for factual reliability.',
    'Scrutinize every SPECIFIC claim: names, dates, numbers, quotes, and causal assertions.',
    'reliability 1-5: 5 = every specific is accurate/verifiable; 3 = mostly right but a couple of dubious specifics; 1 = multiple likely-fabricated or wrong specifics.',
    'suspectClaims: list the specific claims you believe are inaccurate, fabricated, or unverifiable (empty array if none).',
    'Return ONLY the JSON the schema asks for.',
  ].join('\n')
  const body = article.sections.map((s) => (s.heading ? `${s.heading}\n` : '') + s.body).join('\n\n')
  const user = `Article title: ${article.title}\n\n${body}`
  return { system, user }
}

// Fence-tolerant parse (mirrors generation.ts; kept local so eval is standalone).
function parseLoose(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  return JSON.parse(cleaned)
}

type WriterResult = {
  model: string
  valid: boolean // produced contract-valid JSON?
  pass: boolean // passed the judge gate?
  surpriseScore: number // 1-5
  costUsd: number // generation + judge
  latencyMs: number // full gen + judge (perceived latency)
  title: string
  error: string
}

// Default WRITER candidates to bake off. Override via args.candidates with exact
// API model ids if these differ on the account.
const DEFAULT_CANDIDATES = ['gpt-5.4-mini', 'gemini-3-flash', 'claude-haiku-4-5-20251001']

/**
 * Writer model bake-off (architecture doc §3, "decide by eval"). For each
 * candidate: generate one article from the same prompt, validate it against the
 * contract, and score it with a FIXED neutral judge — reporting validity,
 * surprise, pass/fail, and total $ so we choose cost-per-quality on real data.
 *
 * Run: npx convex run eval:writers '{"prompt":"colonial history of Kenya"}'
 * Needs the relevant server env keys (OPENAI_API_KEY, GEMINI_API_KEY,
 * ANTHROPIC_API_KEY); a missing key or wrong model id is reported per-candidate,
 * not fatal.
 */
export const writers = internalAction({
  args: {
    prompt: v.optional(v.string()),
    candidates: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<WriterResult[]> => {
    const prompt = (args.prompt ?? 'colonial history of Kenya').slice(0, 500)
    const candidates = args.candidates ?? DEFAULT_CANDIDATES
    const judge = providerForModel(EVAL_JUDGE) // one neutral judge across all candidates
    const system = buildSystemPrefix()
    const user = `The reader wants to learn about: ${prompt}\nFind a genuinely surprising, specific angle grounded in a concrete detail. Return the article as JSON.`

    const results: WriterResult[] = []
    for (const model of candidates) {
      const t0 = Date.now()
      const r: WriterResult = { model, valid: false, pass: false, surpriseScore: 0, costUsd: 0, latencyMs: 0, title: '', error: '' }
      try {
        const gen = await providerForModel(model).generate({
          model,
          system,
          user,
          jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
        })
        r.costUsd += gen.costUsd

        let parsed: ReturnType<typeof validateArticleOutput>
        try {
          parsed = validateArticleOutput(parseLoose(gen.text))
        } catch {
          parsed = { ok: false as const, errors: ['invalid/non-JSON output'] }
        }
        if (!parsed.ok) {
          r.error = parsed.errors.slice(0, 3).join('; ')
          results.push(r)
          continue
        }
        r.valid = true
        r.title = parsed.data.title

        const jp = buildJudgePrompt(parsed.data)
        const jr = await judge.generate({
          model: EVAL_JUDGE,
          system: jp.system,
          user: jp.user,
          jsonSchema: { name: 'wonder_judge', schema: judgeJsonSchema() },
        })
        r.costUsd += jr.costUsd
        try {
          const jv = validateJudge(parseLoose(jr.text))
          if (jv.ok) {
            r.surpriseScore = jv.data.surpriseScore
            r.pass = judgePasses(jv.data)
          }
        } catch {
          /* judge parse failed → leave score 0 */
        }
      } catch (e) {
        r.error = e instanceof Error ? e.message : String(e)
      }
      r.latencyMs = Date.now() - t0
      results.push(r)
    }
    return results
  },
})

// --- Category-spanning engine eval -----------------------------------------
// Scores one generation STRATEGY (model + optional temperature) across the six
// content categories, on quality (valid / judge-pass / surprise) + cost +
// latency. Run different strategies and compare aggregates to optimize.

type CategoryTopic = { category: string; prompt: string }

const CATEGORY_TOPICS: readonly CategoryTopic[] = [
  { category: 'history', prompt: 'colonial railways in Kenya' },
  { category: 'science', prompt: 'CRISPR gene editing' },
  { category: 'culture', prompt: 'the history of jazz' },
  { category: 'ai', prompt: 'how transformer models work' },
  { category: 'psychology', prompt: 'cognitive dissonance' },
  { category: 'design', prompt: 'why brutalist architecture feels honest' },
] as const

type TopicResult = {
  category: string
  prompt: string
  valid: boolean
  pass: boolean
  surprise: number
  // Per-gate judge detail (diagnostic — see which gate fails).
  gates: { angleNonMedian: boolean; openerNonCliched: boolean; contestedOk: boolean } | null
  reliability: number | null // factual reliability 1-5 (only when factcheck:true)
  route: 'story' | 'concept' | null // which architecture the router chose (only when routed:true)
  // Holistic quality vector + composite + deterministic length (only when quality:true).
  quality: (QualityResult & { composite: number }) | null
  length: LengthMetrics | null
  costUsd: number
  latencyMs: number
  title: string
  error: string
}

/**
 * Engine strategy eval. Run: npx convex run eval:engine '{"model":"gpt-5.4-mini"}'
 * Optional: temperature (omit for reasoning models), topics override.
 * Returns { aggregate, perTopic } so strategies are comparable at a glance.
 */
export const engine = internalAction({
  args: {
    model: v.optional(v.string()),
    temperature: v.optional(v.number()),
    samples: v.optional(v.number()), // best-of-N: generate N drafts, keep highest-surprise
    angleDirective: v.optional(v.string()), // prompt-strategy A/B (the angle instruction)
    ground: v.optional(v.boolean()), // topic-level source pack (Wikipedia + web hops)
    ground2hop: v.optional(v.boolean()), // 2-hop: find an angle first, then retrieve FOR that angle
    factcheck: v.optional(v.boolean()), // also score factual reliability of the best draft (1-5)
    // Holistic quality: read the FULL best draft and score writingCraft, insight,
    // specificity, structure, coherence, holdsAttention (1-5 each) + lengthFit,
    // plus deterministic word/section counts. This is the axis for deciding a
    // latency/quality trade — surprise alone can hold while craft/depth slip.
    quality: v.optional(v.boolean()),
    // Single-pass system-prompt A/B (intended with routed OFF): which craft
    // directive to bake in. 'baseline' == the current preview prompt. Lets us
    // hunt a single-pass prompt that matches critique-revise quality at ~1/3 latency.
    systemVariant: v.optional(
      v.union(v.literal('baseline'), v.literal('arc'), v.literal('editor'), v.literal('full')),
    ),
    // Measure the REAL production critical path: run the full topic router
    // (classify → story critique-revise / concept single-pass) instead of one
    // bare generate call, so latencyMs reflects what a user actually waits for.
    // Mutually exclusive with grounding flags (the production paths are knowledge-only).
    routed: v.optional(v.boolean()),
    topics: v.optional(v.array(v.object({ category: v.string(), prompt: v.string() }))),
  },
  handler: async (ctx, args) => {
    const model = args.model ?? MODEL_IDS.writer
    const topics = args.topics ?? CATEGORY_TOPICS
    const judge = providerForModel(EVAL_JUDGE)
    const system = args.systemVariant
      ? buildSinglePassSystemPrefix(args.systemVariant as SinglePassVariant)
      : buildSystemPrefix()
    const angleDirective =
      args.angleDirective ?? 'Find a genuinely surprising, specific angle grounded in a concrete detail.'

    const samples = Math.max(1, args.samples ?? 1)
    const perTopic: TopicResult[] = []
    for (const { category, prompt } of topics) {
      const t0 = Date.now()
      const r: TopicResult = { category, prompt, valid: false, pass: false, surprise: 0, gates: null, reliability: null, route: null, quality: null, length: null, costUsd: 0, latencyMs: 0, title: '', error: '' }
      // Grounding strategies (compared against ungrounded):
      //  ground       → topic-level pack (Wikipedia + web). Shown to SUPPRESS
      //                 surprise: top results for a broad topic are median content.
      //  ground2hop   → the architecture's design: find a candidate ANGLE first
      //                 (cheap ungrounded draft), then retrieve FOR that angle
      //                 (Exa contrarian hop) and compose from those specifics.
      let sourceBlock = ''
      if (args.ground2hop) {
        // Hop 1: cheap draft to surface a candidate angle.
        const draft = await providerForModel(model).generate({
          model,
          system,
          user: `The reader wants to learn about: ${prompt}\n${angleDirective}\nReturn the article as JSON.`,
          temperature: args.temperature,
          jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
        })
        r.costUsd += draft.costUsd
        let angle = prompt
        try {
          const d = validateArticleOutput(parseLoose(draft.text))
          if (d.ok) angle = d.data.angle || d.data.subtitle || d.data.title || prompt
        } catch {
          /* fall back to topic as the hop-2 query */
        }
        // Hop 2: retrieve FOR the angle (primary topic + contrarian angle sources).
        const pack = await gatherSourcePack({ topic: prompt, angle, webSearch: true })
        if (pack.length) {
          sourceBlock =
            `\nA promising angle to develop: ${angle}\nGround that angle in these sources (do not just summarize them):\n` +
            pack.map((s, i) => `[${i + 1}] (${s.role}, ${s.domain}) ${s.text} — ${s.url}`).join('\n')
        }
      } else if (args.ground) {
        const pack = await gatherSourcePack({ topic: prompt, webSearch: true })
        if (pack.length) {
          sourceBlock =
            '\nCompose from these sources:\n' +
            pack.map((s, i) => `[${i + 1}] (${s.role}, ${s.domain}) ${s.text} — ${s.url}`).join('\n')
        }
      }
      const user = `The reader wants to learn about: ${prompt}\n${angleDirective}${sourceBlock}\nReturn the article as JSON.`
      // Best-of-N: generate `samples` drafts, judge each, keep the highest-surprise.
      let bestSurprise = -1
      let bestData: { title: string; angle?: string; sections: Array<{ heading?: string; body: string }> } | null = null
      for (let s = 0; s < samples; s += 1) {
        try {
          // routed → run the full production critical path (router + critique-
          // revise / single-pass) so latencyMs is what a user actually waits for.
          // Otherwise a single bare generate (the strategy-comparison default).
          let parsed: ReturnType<typeof validateArticleOutput>
          if (args.routed) {
            const routed = await generateRouted(providerForModel(model), model, system, prompt, user, 1)
            r.costUsd += routed.costUsd
            r.route = routed.route
            parsed = { ok: true as const, data: routed.out }
          } else {
            const gen = await providerForModel(model).generate({
              model,
              system,
              user,
              temperature: args.temperature,
              jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
            })
            r.costUsd += gen.costUsd
            try {
              parsed = validateArticleOutput(parseLoose(gen.text))
            } catch {
              parsed = { ok: false as const, errors: ['invalid/non-JSON output'] }
            }
          }
          if (!parsed.ok) {
            if (!r.valid) r.error = parsed.errors.slice(0, 2).join('; ')
            continue
          }
          const jp = buildJudgePrompt(parsed.data)
          const jr = await judge.generate({
            model: EVAL_JUDGE,
            system: jp.system,
            user: jp.user,
            jsonSchema: { name: 'wonder_judge', schema: judgeJsonSchema() },
          })
          r.costUsd += jr.costUsd
          let surprise = 0
          let pass = false
          let gates: TopicResult['gates'] = null
          try {
            const jv = validateJudge(parseLoose(jr.text))
            if (jv.ok) {
              surprise = jv.data.surpriseScore
              pass = judgePasses(jv.data)
              gates = {
                angleNonMedian: jv.data.angleNonMedian,
                openerNonCliched: jv.data.openerNonCliched,
                contestedOk: jv.data.contestedNotStatedAsSettled,
              }
            }
          } catch {
            /* judge parse failed for this draft */
          }
          // Keep the best draft so far (by surprise).
          if (surprise > bestSurprise) {
            bestSurprise = surprise
            r.valid = true
            r.title = parsed.data.title
            r.surprise = surprise
            r.pass = pass
            r.gates = gates
            r.error = ''
            bestData = { title: parsed.data.title, angle: parsed.data.angle, sections: parsed.data.sections }
          }
        } catch (e) {
          if (!r.valid) r.error = e instanceof Error ? e.message : String(e)
        }
      }
      // Holistic quality pass on the chosen draft — reads the FULL article and
      // scores craft/insight/specificity/structure/coherence/attention + lengthFit.
      // Deterministic length metrics are computed regardless (no model needed).
      if (bestData) r.length = lengthMetrics(bestData.sections)
      if (args.quality && bestData) {
        try {
          const qp = buildQualityPrompt(bestData)
          const qr = await providerForModel(EVAL_JUDGE).generate({
            model: EVAL_JUDGE,
            system: qp.system,
            user: qp.user,
            jsonSchema: { name: 'wonder_quality', schema: qualityJsonSchema() },
          })
          r.costUsd += qr.costUsd
          const qv = validateQuality(parseLoose(qr.text))
          if (qv.ok) r.quality = { ...qv.data, composite: compositeQuality(qv.data) }
        } catch {
          /* quality judge failed for this topic; leave quality null */
        }
      }
      // Factual-accuracy pass on the chosen draft (the axis surprise can't see).
      if (args.factcheck && bestData) {
        try {
          const fp = buildFactcheckPrompt(bestData)
          const fr = await providerForModel(FACTCHECK_MODEL).generate({
            model: FACTCHECK_MODEL,
            system: fp.system,
            user: fp.user,
            jsonSchema: { name: 'wonder_factcheck', schema: factcheckJsonSchema() },
          })
          r.costUsd += fr.costUsd
          const fc = parseLoose(fr.text) as { reliability?: number }
          if (typeof fc.reliability === 'number') {
            r.reliability = Math.max(1, Math.min(5, Math.round(fc.reliability)))
          }
        } catch {
          /* factcheck failed for this topic; leave reliability null */
        }
      }
      r.latencyMs = Date.now() - t0
      perTopic.push(r)
    }

    const n = perTopic.length || 1
    const sum = (f: (t: TopicResult) => number) => perTopic.reduce((s, t) => s + f(t), 0)
    // Surprise is only meaningful for articles that were actually judged — average
    // over valid topics so a failed topic (surprise 0) doesn't skew the comparison.
    const valid = perTopic.filter((t) => t.valid)
    const nv = valid.length || 1
    const rated = perTopic.filter((t) => t.reliability != null)
    // Holistic-quality aggregates (only when quality:true). Report the composite
    // AND every dimension averaged, so a trade is judged on the whole vector — a
    // strategy can hold the composite while a single dimension (craft, depth)
    // quietly drops. avgWords pairs with lengthFit for the length picture.
    const judged = perTopic.filter((t) => t.quality != null)
    const qAvg = (k: keyof QualityResult) =>
      judged.length
        ? +(judged.reduce((s, t) => s + ((t.quality?.[k] as number) ?? 0), 0) / judged.length).toFixed(2)
        : null
    const withLen = perTopic.filter((t) => t.length != null)
    const qualityAgg = judged.length
      ? {
          avgComposite: +(judged.reduce((s, t) => s + (t.quality?.composite ?? 0), 0) / judged.length).toFixed(2),
          writingCraft: qAvg('writingCraft'),
          insight: qAvg('insight'),
          specificity: qAvg('specificity'),
          structure: qAvg('structure'),
          coherence: qAvg('coherence'),
          holdsAttention: qAvg('holdsAttention'),
          lengthFit: {
            too_thin: judged.filter((t) => t.quality?.lengthFit === 'too_thin').length,
            right: judged.filter((t) => t.quality?.lengthFit === 'right').length,
            padded: judged.filter((t) => t.quality?.lengthFit === 'padded').length,
          },
        }
      : null
    return {
      aggregate: {
        model,
        temperature: args.temperature ?? null,
        samples,
        systemVariant: args.systemVariant ?? null,
        strategy: args.routed
          ? 'routed'
          : args.ground2hop
            ? 'ground2hop'
            : args.ground
              ? 'ground'
              : 'knowledge-only',
        topics: perTopic.length,
        validRate: +(perTopic.filter((t) => t.valid).length / n).toFixed(2),
        passRate: +(perTopic.filter((t) => t.pass).length / n).toFixed(2),
        avgSurprise: +(valid.reduce((s, t) => s + t.surprise, 0) / nv).toFixed(2), // over valid only
        avgReliability: rated.length
          ? +(rated.reduce((s, t) => s + (t.reliability ?? 0), 0) / rated.length).toFixed(2)
          : null, // factual reliability 1-5, over factchecked topics (null if not run)
        // Holistic quality vector (quality:true only) — the axis for trade decisions.
        quality: qualityAgg,
        avgWords: withLen.length
          ? Math.round(withLen.reduce((s, t) => s + (t.length?.words ?? 0), 0) / withLen.length)
          : null,
        // Route split (routed:true only) — how many topics took each architecture.
        routes: args.routed
          ? {
              story: perTopic.filter((t) => t.route === 'story').length,
              concept: perTopic.filter((t) => t.route === 'concept').length,
            }
          : null,
        avgCostUsd: +(sum((t) => t.costUsd) / n).toFixed(5), // per attempt (incl failures)
        avgLatencyMs: Math.round(sum((t) => t.latencyMs) / n), // per attempt
      },
      perTopic,
    }
  },
})
