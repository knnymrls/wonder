import { v } from 'convex/values'
import { internalAction } from './_generated/server'
import { providerForModel, MODEL_IDS } from '../lib/ai/model'
import { buildSystemPrefix } from '../lib/ai/prompt'
import { articleOutputJsonSchema, validateArticleOutput, type ParsedArticleOutput } from '../lib/ai/output-schema'
import { webSearch } from '../lib/ai/sources'

// Architecture bake-off (the real "try different architectures" loop). Compares
// the single-pass generator against a multi-stage EDITORIAL PIPELINE that mirrors
// how great explanatory writing is actually made: angle → reporting → structured
// draft → line-edit → package. Judged PAIRWISE by a demanding editor (far more
// discriminating than absolute 1-5), with both orders run to cancel position bias.

const WRITER = MODEL_IDS.writer // gpt-5.4-mini — the pipeline's power is the stages, not a bigger model
const PAIRWISE_JUDGE = process.env.WONDER_EVAL_JUDGE ?? 'gpt-5.4'

function parseLoose(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  return JSON.parse(cleaned)
}

const BAKEOFF_TOPICS = [
  { category: 'history', prompt: 'colonial railways in Kenya' },
  { category: 'science', prompt: 'CRISPR gene editing' },
  { category: 'ai', prompt: 'how transformer models work' },
] as const

// --- Single-pass baseline (the current production architecture) --------------

async function singlePass(prompt: string): Promise<{ out: ParsedArticleOutput | null; costUsd: number }> {
  const res = await providerForModel(WRITER).generate({
    model: WRITER,
    system: buildSystemPrefix(),
    user: `The reader wants to learn about: ${prompt}\nFind a genuinely surprising, specific, non-obvious angle grounded in a concrete detail. Rely on well-established knowledge; do not invent specifics. Return the article as JSON.`,
    jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
  })
  try {
    const v = validateArticleOutput(parseLoose(res.text))
    return { out: v.ok ? v.data : null, costUsd: res.costUsd }
  } catch {
    return { out: null, costUsd: res.costUsd }
  }
}

// --- Editorial pipeline architecture -----------------------------------------

const angleSchema = {
  type: 'object',
  properties: {
    thesis: { type: 'string' }, // the specific, non-obvious angle (a claim, not a topic)
    whyItMatters: { type: 'string' },
    surprisingFact: { type: 'string' },
    searchQueries: { type: 'array', items: { type: 'string' } }, // for the reporting hop
  },
  required: ['thesis', 'whyItMatters', 'surprisingFact', 'searchQueries'],
  additionalProperties: false,
}

const reportSchema = {
  type: 'object',
  properties: { specifics: { type: 'array', items: { type: 'string' } } },
  required: ['specifics'],
  additionalProperties: false,
}

async function pipeline(prompt: string): Promise<{ out: ParsedArticleOutput | null; costUsd: number; stages: string[] }> {
  const writer = providerForModel(WRITER)
  let cost = 0
  const stages: string[] = []

  // 1. ANGLE — find a specific, non-obvious thesis (not a topic) + reporting queries.
  const angleRes = await writer.generate({
    model: WRITER,
    system: [
      'You are a magazine editor pitching ONE story angle for a short learning article.',
      'An angle is a SPECIFIC, non-obvious CLAIM — "the railway built Nairobi by accident", not "the history of railways".',
      'It should make a well-read person think "huh, I did not know that." Avoid the median framing everyone uses.',
      'searchQueries: 2-3 precise web queries that would surface CONCRETE specifics for this angle (numbers, names, dates, the telling anecdote).',
      'Return ONLY the JSON the schema asks for.',
    ].join('\n'),
    user: `Topic: ${prompt}`,
    jsonSchema: { name: 'angle', schema: angleSchema },
  })
  cost += angleRes.costUsd
  let angle: { thesis: string; whyItMatters: string; surprisingFact: string; searchQueries: string[] }
  try {
    angle = parseLoose(angleRes.text) as typeof angle
  } catch {
    return { out: null, costUsd: cost, stages: ['angle:parse-fail'] }
  }
  stages.push(`angle: ${angle.thesis}`)

  // 2. REPORTING — search the ANGLE (not the topic) for concrete specifics, then distill.
  const queries = (angle.searchQueries ?? []).slice(0, 3)
  const hits: Array<{ text: string; url: string; domain: string }> = []
  for (const q of queries) {
    try {
      const r = await webSearch(q, 3)
      hits.push(...r.slice(0, 2))
    } catch {
      /* a failed search hop is non-fatal */
    }
  }
  let specifics: string[] = []
  if (hits.length) {
    const reportRes = await writer.generate({
      model: WRITER,
      system: [
        'You are a reporter extracting CONCRETE specifics for an article angle.',
        'From the sources, pull facts a great writer would use: exact numbers, dates, names, the vivid telling detail.',
        'Pull FACTS, not quotes — no "X said" or "according to Y". State the underlying fact itself.',
        'Keep only specifics that are concrete and that genuinely support the angle. Discard generic background.',
        'Return ONLY the JSON the schema asks for (specifics: string[]).',
      ].join('\n'),
      user: `Angle: ${angle.thesis}\n\nSources:\n${hits.map((h, i) => `[${i + 1}] (${h.domain}) ${h.text} — ${h.url}`).join('\n')}`,
      jsonSchema: { name: 'report', schema: reportSchema },
    })
    cost += reportRes.costUsd
    try {
      specifics = (parseLoose(reportRes.text) as { specifics: string[] }).specifics ?? []
    } catch {
      specifics = []
    }
  }
  stages.push(`report: ${specifics.length} specifics from ${hits.length} sources`)

  // 3. DRAFT — write to a real structure (lede → nut graf → escalating body → kicker).
  const specificsBlock = specifics.length
    ? `Reported specifics to weave in (use the concrete ones; do not invent others):\n${specifics.map((s) => `- ${s}`).join('\n')}`
    : 'No outside specifics available — rely on well-established knowledge; do not fabricate specifics.'
  const draftRes = await writer.generate({
    model: WRITER,
    system: [
      buildSystemPrefix(),
      '',
      'You are drafting a short feature to a deliberate STRUCTURE:',
      '- LEDE: open on a concrete scene, fact, or tension — never a definition or "Have you ever wondered".',
      '- NUT GRAF: one beat naming the stakes — why this is surprising / why it matters.',
      '- BODY: 2-3 beats that ESCALATE, each anchored in a specific detail, not generalities.',
      '- KICKER: a final line that resonates or reframes — earns the ending.',
      'Voice: confident, specific, human. Cut every cliché, hedge, and "in conclusion".',
      'Absorb the specifics into your OWN explanation — never quote, cite, or attribute ("researchers say", "according to"). The reader must never feel they are reading a survey of sources.',
      'Write the article as flowing prose (you may use short section breaks). Do NOT return JSON yet.',
    ].join('\n'),
    user: `Topic: ${prompt}\nAngle (thesis): ${angle.thesis}\nWhy it matters: ${angle.whyItMatters}\nAnchor surprise: ${angle.surprisingFact}\n\n${specificsBlock}`,
  })
  cost += draftRes.costUsd
  stages.push('draft')

  // 4. LINE-EDIT — a demanding editor tears it apart and rewrites.
  const editRes = await writer.generate({
    model: WRITER,
    system: [
      'You are a ruthless line editor. Rewrite the draft to be sharper and more specific.',
      'Kill: clichés, hedging, throat-clearing, "plays a crucial role", generic AI cadence, any sentence that states the obvious.',
      'Strengthen: the lede hook, the concreteness of every claim, the transitions, and especially the kicker.',
      'Keep it tight — every sentence must earn its place. Return ONLY the revised article prose (no commentary, no JSON).',
    ].join('\n'),
    user: draftRes.text,
  })
  cost += editRes.costUsd
  stages.push('edit')

  // 5. PACKAGE — turn the finished prose into the article JSON contract.
  const pkgRes = await writer.generate({
    model: WRITER,
    system: [
      buildSystemPrefix(),
      '',
      'Package the FINISHED article below into the required JSON. Preserve its wording, structure, and voice — do not rewrite or blandify it. Split it into sections, and fill every required field (subtitle, takeaways, threads, imageIntent, etc.).',
      'TITLE: write a SHARP, specific, angle-driven headline that captures the surprise — e.g. "The railway that made Nairobi by accident", NEVER a generic topic label like "Colonial Railways in Kenya". The title must not be the topic restated.',
      'Return ONLY the JSON.',
    ].join('\n'),
    user: `Topic: ${prompt}\nAngle: ${angle.thesis}\n\nFinished article:\n${editRes.text}`,
    jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
  })
  cost += pkgRes.costUsd
  stages.push('package')
  try {
    const v = validateArticleOutput(parseLoose(pkgRes.text))
    return { out: v.ok ? v.data : null, costUsd: cost, stages }
  } catch {
    return { out: null, costUsd: cost, stages: [...stages, 'package:parse-fail'] }
  }
}

// --- Router: pick the architecture that fits the topic -----------------------
// The bake-off showed no universal winner — the editorial pipeline wins on
// STORY/reporting-rich topics (specific people, dates, examples, a narrative arc),
// single-pass wins on CONCEPTUAL explainers (a clean mental model of a mechanism).
// The router classifies, then sends each topic to the architecture that fits.

const classifySchema = {
  type: 'object',
  properties: { kind: { type: 'string', enum: ['story', 'concept'] }, reason: { type: 'string' } },
  required: ['kind', 'reason'],
  additionalProperties: false,
}

async function classify(prompt: string): Promise<{ kind: 'story' | 'concept'; costUsd: number }> {
  const res = await providerForModel(WRITER).generate({
    model: WRITER,
    system: [
      'Decide what kind of article would be BEST for this topic.',
      '"story": driven by specific people, places, dates, events, or examples — history, a movement, an origin. ALSO any theory, effect, or phenomenon with a famous origin study/experiment/discovery: the study itself IS the best article (e.g. cognitive dissonance → the failed-prophecy study). Reporting concrete specifics makes these great.',
      '"concept": ONLY a pure mechanism or algorithm with no human story — how a machine/process works step by step (how transformers work, how CRISPR cuts DNA). A crisp first-principles explanation makes it great; outside reporting fragments it.',
      'When in doubt, prefer "story" — concrete beats abstract.',
      'Return ONLY the JSON the schema asks for.',
    ].join('\n'),
    user: `Topic: ${prompt}`,
    jsonSchema: { name: 'classify', schema: classifySchema },
  })
  try {
    const d = parseLoose(res.text) as { kind: 'story' | 'concept' }
    return { kind: d.kind === 'concept' ? 'concept' : 'story', costUsd: res.costUsd }
  } catch {
    return { kind: 'story', costUsd: res.costUsd } // default to the pipeline on parse failure
  }
}

async function routed(prompt: string): Promise<{ out: ParsedArticleOutput | null; costUsd: number; stages: string[] }> {
  const c = await classify(prompt)
  if (c.kind === 'story') {
    const r = await pipeline(prompt)
    return { ...r, costUsd: r.costUsd + c.costUsd, stages: [`route:story`, ...r.stages] }
  }
  const r = await singlePass(prompt)
  return { out: r.out, costUsd: r.costUsd + c.costUsd, stages: ['route:concept', 'single-pass'] }
}

// --- Critique-revise architecture (iterative self-editing, NO reporting) -----
// Tests whether a draft → harsh-critique → rewrite loop (knowledge-only) lifts
// quality on its own — isolating the editorial EDITING from the pipeline's
// reporting. Cheaper than the full pipeline (3 calls, no web hops).

async function critiqueRevise(prompt: string): Promise<{ out: ParsedArticleOutput | null; costUsd: number; stages: string[] }> {
  const writer = providerForModel(WRITER)
  let cost = 0

  // 1. Structured knowledge-only draft (lede → nut graf → escalation → kicker).
  const draftRes = await writer.generate({
    model: WRITER,
    system: [
      buildSystemPrefix(),
      '',
      'Draft a short feature to a deliberate STRUCTURE: LEDE (concrete hook, never a definition) → NUT GRAF (the stakes) → BODY (2-3 escalating beats, each on a specific detail) → KICKER (a final line that lands).',
      'Find a genuinely surprising, specific, non-obvious angle. Rely on well-established knowledge; do not invent specifics. Confident, human voice — no clichés or hedging. Return flowing prose, NOT JSON.',
    ].join('\n'),
    user: `The reader wants to learn about: ${prompt}`,
  })
  cost += draftRes.costUsd

  // 2. Harsh editorial critique against a rubric.
  const critRes = await writer.generate({
    model: WRITER,
    system: [
      'You are a ruthless magazine editor. Critique this draft against: specificity (concrete vs vague), structure (real lede + escalation + kicker), insight (non-obvious vs Wikipedia overview), voice (fresh vs AI boilerplate), and generic-AI tells.',
      'Be specific and harsh. List the concrete changes that would make it genuinely great. Return the critique as plain notes.',
    ].join('\n'),
    user: draftRes.text,
  })
  cost += critRes.costUsd

  // 3. Revise per the critique.
  const revRes = await writer.generate({
    model: WRITER,
    system: [
      'Rewrite the draft applying every critique note. Sharpen the lede, make every claim concrete, tighten, and land the kicker. Kill all clichés and hedging. Return ONLY the revised article prose (no commentary, no JSON).',
    ].join('\n'),
    user: `DRAFT:\n${draftRes.text}\n\nCRITIQUE:\n${critRes.text}`,
  })
  cost += revRes.costUsd

  // 4. Package into the JSON contract (sharp headline).
  const pkgRes = await writer.generate({
    model: WRITER,
    system: [
      buildSystemPrefix(),
      '',
      'Package the finished article into the required JSON. Preserve wording, structure, and voice. TITLE: a sharp, specific, angle-driven headline that captures the surprise — never a generic topic label. Fill every required field. Return ONLY the JSON.',
    ].join('\n'),
    user: `Topic: ${prompt}\n\nFinished article:\n${revRes.text}`,
    jsonSchema: { name: 'wonder_article', schema: articleOutputJsonSchema() },
  })
  cost += pkgRes.costUsd
  try {
    const v = validateArticleOutput(parseLoose(pkgRes.text))
    return { out: v.ok ? v.data : null, costUsd: cost, stages: ['draft', 'critique', 'revise', 'package'] }
  } catch {
    return { out: null, costUsd: cost, stages: ['draft', 'critique', 'revise', 'package:parse-fail'] }
  }
}

// --- Pairwise editorial judge ------------------------------------------------

function renderArticle(a: ParsedArticleOutput): string {
  return `${a.title}\n${a.subtitle}\n\n${a.sections.map((s) => (s.heading ? `## ${s.heading}\n` : '') + s.body).join('\n\n')}`
}

const pairwiseSchema = {
  type: 'object',
  properties: {
    winner: { type: 'string', enum: ['A', 'B', 'tie'] },
    aGeneric: { type: 'boolean' },
    bGeneric: { type: 'boolean' },
    reason: { type: 'string' },
  },
  required: ['winner', 'aGeneric', 'bGeneric', 'reason'],
  additionalProperties: false,
}

async function pairwise(
  a: ParsedArticleOutput,
  b: ParsedArticleOutput,
): Promise<{ winner: 'A' | 'B' | 'tie'; aGeneric: boolean; bGeneric: boolean; reason: string; costUsd: number } | null> {
  const res = await providerForModel(PAIRWISE_JUDGE).generate({
    model: PAIRWISE_JUDGE,
    system: [
      'You are a demanding magazine editor comparing two short learning articles on the same topic.',
      'Pick which reads like genuinely GREAT explanatory writing rather than a generic AI summary.',
      'Weigh, in order: SPECIFICITY (concrete facts/numbers/names/vivid detail vs vague generality);',
      'STRUCTURE (a real lede hook, escalation, a kicker that lands vs a flat list/overview);',
      'INSIGHT (a non-obvious angle that teaches vs a Wikipedia-flavored summary); VOICE (fresh, human vs hedgy AI boilerplate); ENDING.',
      'Be harsh about generic-AI tells: "plays a crucial role", "in conclusion", listy throat-clearing, hedging, stating the obvious.',
      'aGeneric/bGeneric: true if that article reads like a generic AI/Wikipedia summary.',
      'Return ONLY the JSON the schema asks for; reason = one sentence.',
    ].join('\n'),
    user: `ARTICLE A:\n${renderArticle(a)}\n\n---\n\nARTICLE B:\n${renderArticle(b)}`,
    jsonSchema: { name: 'pairwise', schema: pairwiseSchema },
  })
  try {
    const d = parseLoose(res.text) as { winner: 'A' | 'B' | 'tie'; aGeneric: boolean; bGeneric: boolean; reason: string }
    return { ...d, costUsd: res.costUsd }
  } catch {
    return null
  }
}

type Challenger = (prompt: string) => Promise<{ out: ParsedArticleOutput | null; costUsd: number; stages: string[] }>

export const bakeoff = internalAction({
  args: {
    topics: v.optional(v.array(v.object({ category: v.string(), prompt: v.string() }))),
    mode: v.optional(v.string()), // challenger: 'pipeline' (default) | 'routed' | 'critique'
    trials: v.optional(v.number()), // repeats per topic to denoise the pairwise judge (default 1)
  },
  handler: async (ctx, args) => {
    const topics = args.topics ?? BAKEOFF_TOPICS
    const challenger: Challenger =
      args.mode === 'routed' ? routed : args.mode === 'critique' ? critiqueRevise : pipeline
    const trials = Math.max(1, Math.min(5, Math.floor(Number(args.trials ?? 1)) || 1))
    const perTopic: Array<Record<string, unknown>> = []

    for (const { category, prompt } of topics) {
      const t0 = Date.now()
      let cWins = 0
      let sWins = 0
      let ties = 0
      let baseGen = 0
      let chalGen = 0
      let cost = 0
      let exampleTitle = ''
      const reasons: string[] = []
      for (let i = 0; i < trials; i += 1) {
        try {
          const [base, chal] = await Promise.all([singlePass(prompt), challenger(prompt)])
          cost += base.costUsd + chal.costUsd
          if (!base.out || !chal.out) continue
          if (!exampleTitle) exampleTitle = chal.out.title
          // Pairwise BOTH orders (cancel position bias): the challenger only wins if consistent.
          const fwd = await pairwise(base.out, chal.out) // A=single, B=challenger
          const rev = await pairwise(chal.out, base.out) // A=challenger, B=single
          if (fwd) cost += fwd.costUsd
          if (rev) cost += rev.costUsd
          if (fwd && rev) {
            const fwdSays = fwd.winner === 'A' ? 's' : fwd.winner === 'B' ? 'c' : 't'
            const revSays = rev.winner === 'A' ? 'c' : rev.winner === 'B' ? 's' : 't'
            const verdict = fwdSays === revSays ? fwdSays : 't'
            if (verdict === 'c') cWins += 1
            else if (verdict === 's') sWins += 1
            else ties += 1
            if (fwd.aGeneric) baseGen += 1
            if (fwd.bGeneric) chalGen += 1
            if (fwd.reason) reasons.push(fwd.reason)
          }
        } catch {
          /* transient model/API error on this trial — skip it, keep the run alive */
        }
      }
      perTopic.push({
        category,
        prompt,
        trials,
        record: `challenger ${cWins}-${sWins}-${ties} (W-L-T)`,
        challengerWins: cWins,
        singlePassWins: sWins,
        ties,
        challengerGenericCount: chalGen,
        baseGenericCount: baseGen,
        exampleTitle,
        sampleReason: reasons[0] ?? '',
        costUsd: +cost.toFixed(5),
        latencyMs: Date.now() - t0,
      })
    }

    const sum = (k: string) => perTopic.reduce((s, t) => s + (t[k] as number), 0)
    const denom = perTopic.length * trials || 1
    return {
      aggregate: {
        mode: args.mode ?? 'pipeline',
        topics: perTopic.length,
        trialsPerTopic: trials,
        comparisons: denom,
        challengerWins: sum('challengerWins'),
        singlePassWins: sum('singlePassWins'),
        ties: sum('ties'),
        challengerWinRate: +(sum('challengerWins') / denom).toFixed(2),
        singlePassWinRate: +(sum('singlePassWins') / denom).toFixed(2),
        challengerGenericRate: +(sum('challengerGenericCount') / denom).toFixed(2),
        baseGenericRate: +(sum('baseGenericCount') / denom).toFixed(2),
        avgCostUsdPerArticle: +(sum('costUsd') / denom).toFixed(5),
      },
      perTopic,
    }
  },
})
