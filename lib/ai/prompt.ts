// Prompt assembly (architecture doc §4 step 5, §7, §9).
//
// Two halves, deliberately split at the prompt-cache breakpoint:
//   - System PREFIX: byte-stable across all users (voice + rules + exemplar +
//     visual guidance). Versioned via PROMPT_VERSION; assert byte-stability in CI.
//   - User MESSAGE: per-article context (profile, chosen topic/angle, the
//     retrieved source pack the article composes FROM, opener archetype).

import type { ArticleGenerationInput } from './article-contract'
import type { DepthPreference } from '@/features/profile/types'
import type { Snippet } from './grounding-policy'
import { buildVoiceDirective, openerInstruction, type OpenerArchetype } from './voice'

export const PROMPT_VERSION = 'wonder-gen-v2'

// A short, hand-tuned exemplar that locks tone + specificity. Cache-stable.
const GOLD_EXEMPLAR = [
  'Example of the bar (do not reuse its content):',
  '"The 660-mile railway the British finished in 1901 was nicknamed the Lunatic Express —',
  'and the joke aged badly. To lay it they imported 32,000 workers from India, whose',
  'descendants became Kenya\'s merchant class; the line\'s depots became Nairobi. A century',
  'later, freight still moves along that same corridor, which is why a colonial budget',
  'decision still shapes where Kenyan GDP clusters today."',
].join(' ')

const OUTPUT_RULES = [
  'Return ONLY a JSON object matching the provided schema. No prose outside the JSON.',
  'Reason directly into sections[].body — do not write a separate draft first.',
  'Develop the topic FULLY: 5-6 sections, each a short specific heading plus 2-4 substantial paragraphs (3-6 sentences). Do not stop early or summarize prematurely — a complete article runs ~900-1100 words.',
  'Length must come from DEPTH, not padding: every paragraph advances the idea with a fresh specific (mechanism, number, named example, consequence). Cut any sentence that only restates or transitions. A longer article must be MORE surprising, never more diluted.',
  'Every section must carry at least one concrete, checkable specific (a date, number, named example).',
  'Include a structured `visual` ONLY if the topic genuinely has temporal, tabular, causal, or relational structure — never force one.',
  'Populate `visual.data` only from facts present in the provided sources.',
  'threads: 2-3 genuinely different "go deeper" directions, each a specific angle, not a vague restatement.',
  'imageIntent.imageQuery: a 2-4 word depictable subject, not the title. Set depictable=false for abstract topics.',
  'takeaways: exactly 3. smsPreview: <=160 chars, no emoji.',
].join('\n- ')

// The cache-stable system prefix. Identical bytes for every user/article.
export function buildSystemPrefix(): string {
  return [
    buildVoiceDirective(),
    '',
    'Output rules:',
    `- ${OUTPUT_RULES}`,
    '',
    GOLD_EXEMPLAR,
    '',
    `(prompt ${PROMPT_VERSION})`,
  ].join('\n')
}

// --- Single-pass craft directives (preview latency lever) ------------------
// The conversion-critical preview can't afford critique-revise's 3 sequential
// generations (~45s). These blocks bake that loop's machinery — a deliberate
// dramatic ARC and a ruthless SELF-EDIT — INTO the system prompt so ONE pass
// self-applies it. Held as named variants so they can be A/B'd on the holistic
// eval (eval:engine quality:true) before any of them touches the live preview.

// Imposes the draft STRUCTURE the critique-revise draft call forces.
const SINGLE_PASS_ARC = [
  'Build every article as a deliberate ARC, not a list of facts:',
  '- LEDE: open by dropping the reader into a concrete hook — a specific scene, a startling number, a tension. Never a definition, a rhetorical question, or throat-clearing.',
  '- NUT GRAF: in the first section, make the stakes explicit — why this surprises, why it matters.',
  '- ESCALATE: each section raises the stakes or deepens the mechanism past the last. Never just add another parallel fact — build toward something.',
  '- KICKER: end on a final line that lands and reframes — an image, a consequence, a turn. Never a summary or "in the end".',
].join('\n')

// Imposes the ruthless line-edit the critique + revise calls force.
const SINGLE_PASS_EDIT = [
  'You get ONE pass — so write as if a ruthless magazine editor has already been over it. As you draft each section, hold yourself to:',
  '- Specificity: every claim concrete (a name, date, number, mechanism, consequence). Replace anything vague.',
  '- Insight: the reader ends genuinely smarter, not just informed — cut the obvious.',
  '- Voice: fresh and confident; zero clichés, hedging, or AI tells.',
  '- Cut: if a sentence only restates or transitions, delete it.',
  'The article must be MORE surprising the longer it runs, never more diluted. Underdeveloped is a failure — develop the idea fully to a satisfying end; do not stop early.',
].join('\n')

export type SinglePassVariant = 'baseline' | 'arc' | 'editor' | 'full'

// Build a single-pass system prefix for the given variant. `baseline` is exactly
// buildSystemPrefix (the current preview prompt) so the eval A/B is apples-to-apples.
export function buildSinglePassSystemPrefix(variant: SinglePassVariant = 'full'): string {
  if (variant === 'baseline') return buildSystemPrefix()
  const blocks: string[] = [buildVoiceDirective(), '']
  if (variant === 'arc' || variant === 'full') blocks.push(SINGLE_PASS_ARC, '')
  if (variant === 'editor' || variant === 'full') blocks.push(SINGLE_PASS_EDIT, '')
  blocks.push('Output rules:', `- ${OUTPUT_RULES}`, '', GOLD_EXEMPLAR, '', `(prompt ${PROMPT_VERSION}-sp-${variant})`)
  return blocks.join('\n')
}

function formatSources(sources: readonly Snippet[]): string {
  if (sources.length === 0) return 'No external sources retrieved — rely on well-established knowledge only; do not invent specifics.'
  return sources
    .map((s, i) => `[${i + 1}] (${s.role}, ${s.domain}) ${s.text}\n    source: ${s.url}`)
    .join('\n')
}

const DEPTH_GUIDANCE: Record<DepthPreference, string> = {
  light: 'Depth — light: tighter at 4-5 sections, ~750 words. Assume no background; stay accessible.',
  balanced: 'Depth — balanced: ~1000 words across 5-6 sections. Assume a curious generalist.',
  deep: 'Depth — deep: go long at 6-7 sections, ~1400 words with more mechanism and nuance. Assume an engaged reader.',
}

export type UserMessageArgs = {
  input: Pick<ArticleGenerationInput, 'interests' | 'avoidTopics' | 'depthPreference'>
  topic: string
  angle: string
  sourceDetail: string
  sources: readonly Snippet[]
  openerArchetype: OpenerArchetype
  contested: boolean
  avoidAngles?: string[] // top-similar past angles to steer away from (§6)
}

// The per-article user message (after the cache breakpoint).
export function buildUserMessage(a: UserMessageArgs): string {
  const lines = [
    `Topic: ${a.topic}`,
    `Required angle (honor this specific lens): ${a.angle}`,
    `It was sparked by this detail — make it land: ${a.sourceDetail}`,
    '',
    `Reader interests: ${a.input.interests.join(', ') || '(none given)'}`,
    a.input.avoidTopics.length ? `Avoid topics: ${a.input.avoidTopics.join(', ')}` : '',
    DEPTH_GUIDANCE[a.input.depthPreference],
    `Opening move: ${openerInstruction(a.openerArchetype)}`,
    a.avoidAngles?.length ? `Do NOT repeat these recent angles: ${a.avoidAngles.join(' | ')}` : '',
    a.contested
      ? 'This topic is CONTESTED: use attributed framing ("the dominant view is…, though…"), do not state a contested claim as settled, and represent more than one credible position.'
      : '',
    '',
    // Only frame as "compose from these" when sources exist; for the knowledge-only
    // path (empty sources) formatSources returns a stand-alone knowledge instruction.
    a.sources.length ? 'Sources (compose from these; cite specifics only if supported here):' : '',
    formatSources(a.sources),
  ]
  return lines.filter(Boolean).join('\n')
}
