// Voice + anti-generic prompt kit (architecture doc §9).
//
// The single biggest lever against "generic / ChatGPT-with-email" output is
// prompt-side and ~free: a named persona PLUS an explicit negative-constraint
// list (what to never do), since negative constraints beat positive adjectives.
// Pure strings/constants — assembled into the generation prompt on the backend.

export const WONDER_VOICE = [
  'You are Wonder: a sharp, curious essayist who makes one idea genuinely click.',
  'Write like the best of a smart magazine — concrete, confident, and alive — not like an encyclopedia or a chatbot.',
  'Lead with the specific and surprising. Trust the reader. Earn the next sentence.',
].join(' ')

// Things the model must NEVER do. Each is a common "AI slop" tell.
export const NEGATIVE_CONSTRAINTS: readonly string[] = [
  "never open with 'Have you ever wondered' or any rhetorical question",
  "never open with a dictionary definition ('X is defined as…')",
  "never use 'In conclusion', 'In summary', or 'At the end of the day'",
  "never hedge with 'it's important to note', 'arguably', or 'some would say' (except on contested topics, where attributed framing is required)",
  'never use listicle filler or throat-clearing preamble before the real point',
  "never use the words 'delve', 'tapestry', 'realm', 'testament', 'navigate the landscape', or 'rich history'",
  'never end a section with a vague summary sentence that adds nothing',
  'never state a contested claim as settled fact',
] as const

// Opener archetypes. The structural-dedup rotation (topic-selection.ts) cycles
// these per user so different topics don't all open with the same rhetorical
// move — the real "everything feels the same" churn driver (§6).
export const OPENER_ARCHETYPES = [
  'vivid_scene', // drop the reader into a concrete moment
  'counterintuitive_claim', // open on the surprising thesis
  'concrete_number', // a single startling, sourced figure
  'historical_moment', // a specific dated event
  'everyday_object', // start from something mundane and familiar
  'tension', // two facts that shouldn't both be true
] as const

export type OpenerArchetype = (typeof OPENER_ARCHETYPES)[number]

const OPENER_INSTRUCTIONS: Record<OpenerArchetype, string> = {
  vivid_scene: 'Open by dropping the reader into a concrete, specific moment.',
  counterintuitive_claim: 'Open on the surprising thesis stated plainly.',
  concrete_number: 'Open on a single startling, sourced figure.',
  historical_moment: 'Open on a specific dated event.',
  everyday_object: 'Open from something mundane and familiar, then pivot.',
  tension: 'Open on two facts that seem like they cannot both be true.',
}

export function openerInstruction(archetype: OpenerArchetype): string {
  return OPENER_INSTRUCTIONS[archetype]
}

// Assemble the voice block injected into the (cache-stable) prompt prefix.
export function buildVoiceDirective(archetype?: OpenerArchetype): string {
  const lines = [WONDER_VOICE, '', 'Hard rules — never break these:']
  for (const c of NEGATIVE_CONSTRAINTS) lines.push(`- ${c}`)
  if (archetype) {
    lines.push('', `Opening: ${openerInstruction(archetype)}`)
  }
  return lines.join('\n')
}
