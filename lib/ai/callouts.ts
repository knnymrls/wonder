// Inline emphasis callouts — a striking stat or a pull-quote, earned + sparse.
//
// Decoupled from generation (like glossary/media): a cheap call over the finished
// article picks 0-2 moments worth visually emphasizing, using text that already
// appears in the prose so the renderer can place it next to the right passage.
// Best-effort: any failure yields no callouts, never blocks the article.

import type { Callout } from '@/features/articles/types'
import type { ModelProvider } from './model'

const MAX_CALLOUTS = 2

const CALLOUTS_SCHEMA = {
  type: 'object',
  properties: {
    callouts: {
      type: 'array',
      maxItems: MAX_CALLOUTS,
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['stat', 'quote'] },
          text: { type: 'string' },
          label: { type: 'string' },
        },
        required: ['type', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['callouts'],
  additionalProperties: false,
}

export async function extractCallouts(
  provider: ModelProvider,
  model: string,
  article: { title: string; sections: { heading?: string; body: string }[] },
): Promise<Callout[]> {
  const body = article.sections
    .map((s) => (s.heading ? `${s.heading}\n` : '') + s.body)
    .join('\n\n')
  const system = [
    'You pick 0-2 moments in an article worth visually emphasizing for the reader. Each is one of:',
    '- type "stat": a single striking NUMBER or figure from the article. text = the figure EXACTLY as it appears (e.g. "32,000 workers", "$1.2 billion", "2,000 years"). label = a short 2-5 word description of what it measures.',
    '- type "quote": a single punchy, self-contained SENTENCE from the article worth highlighting. text = that sentence, VERBATIM.',
    'Pick only genuinely striking ones that aid emphasis — never filler, never a whole paragraph, never two near-identical ones. text MUST appear in the article verbatim so it can be located. If nothing qualifies, return an empty array.',
    'Return ONLY the JSON.',
  ].join('\n')
  try {
    const res = await provider.generate({
      model,
      system,
      user: `Title: ${article.title}\n\n${body}`,
      jsonSchema: { name: 'callouts', schema: CALLOUTS_SCHEMA },
    })
    const cleaned = res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    const parsed = JSON.parse(cleaned) as {
      callouts?: Array<{ type?: string; text?: string; label?: string }>
    }
    return (parsed.callouts ?? [])
      .filter((c) => c && (c.type === 'stat' || c.type === 'quote') && c.text?.trim())
      // Normalize to the exact stored shapes (a quote must NOT carry a label, or
      // it fails the union validator — the model sometimes adds one anyway).
      .map((c): Callout =>
        c.type === 'stat'
          ? { type: 'stat', text: c.text!.trim(), ...(c.label?.trim() ? { label: c.label.trim() } : {}) }
          : { type: 'quote', text: c.text!.trim() },
      )
      .slice(0, MAX_CALLOUTS)
  } catch {
    return []
  }
}
