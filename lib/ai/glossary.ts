// Glossary: key terms in an article get a Wikipedia-style hover/tap preview.
//
// Fully DECOUPLED from article generation (like inline media): a cheap call over
// the finished article names the notable terms, and each is resolved to a
// Wikipedia REST summary (extract + thumbnail + link) — resolve-or-skip, so a
// term with no clean article is simply dropped. Best-effort: any failure yields
// no glossary, never blocks the article.

import type { GlossaryEntry } from '@/features/articles/types'
import type { ModelProvider } from './model'

const USER_AGENT = 'Wonder/1.0 (https://joinfindu.com; wilson@joinfindu.com)'
const MAX_TERMS = 6

const TERMS_SCHEMA = {
  type: 'object',
  properties: {
    terms: {
      type: 'array',
      maxItems: MAX_TERMS,
      items: { type: 'string' },
    },
  },
  required: ['terms'],
  additionalProperties: false,
}

/** Name the notable, linkable terms in an article worth a preview. */
export async function extractGlossaryTerms(
  provider: ModelProvider,
  model: string,
  article: { title: string; sections: { heading?: string; body: string }[] },
): Promise<string[]> {
  const body = article.sections
    .map((s) => (s.heading ? `${s.heading}\n` : '') + s.body)
    .join('\n\n')
  const system = [
    'You identify the most notable terms in an article that a curious reader might want a quick definition of — specific people, places, organizations, events, works, or well-defined concepts that have their own Wikipedia article.',
    `Return up to ${MAX_TERMS} terms, each EXACTLY as it appears in the article text (so it can be found and underlined). Use the canonical Wikipedia-style name when the article uses it.`,
    'Pick only genuinely notable, lookup-worthy terms — never generic words, common nouns, or vague phrases. Spread them across the article; do not list near-duplicates. If few qualify, return fewer.',
    'Return ONLY the JSON.',
  ].join('\n')
  try {
    const res = await provider.generate({
      model,
      system,
      user: `Title: ${article.title}\n\n${body}`,
      jsonSchema: { name: 'glossary_terms', schema: TERMS_SCHEMA },
    })
    const cleaned = res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    const parsed = JSON.parse(cleaned) as { terms?: string[] }
    return (parsed.terms ?? [])
      .map((t) => (typeof t === 'string' ? t.trim() : ''))
      .filter(Boolean)
      .slice(0, MAX_TERMS)
  } catch {
    return []
  }
}

type SummaryResp = {
  type?: string
  title?: string
  extract?: string
  thumbnail?: { source?: string }
  content_urls?: { desktop?: { page?: string } }
}

/** Resolve one term to a Wikipedia summary, or null (disambiguation/no article). */
async function summarize(term: string): Promise<GlossaryEntry | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(term)}?redirect=true`,
      { headers: { 'User-Agent': USER_AGENT } },
    )
    if (!res.ok) return null
    const d = (await res.json()) as SummaryResp
    // Skip disambiguation pages and empty extracts — not useful as a preview.
    if (d.type === 'disambiguation' || !d.extract || !d.title) return null
    // Enforce https on anything that reaches an href/src — defense in depth
    // against a non-https URL ever flowing from the API into the DOM.
    const url = d.content_urls?.desktop?.page
    if (!url || !url.startsWith('https://')) return null
    const thumbnail = d.thumbnail?.source
    return {
      term,
      title: d.title,
      extract: d.extract,
      thumbnail: thumbnail?.startsWith('https://') ? thumbnail : undefined,
      url,
    }
  } catch {
    return null
  }
}

/**
 * Resolve terms to glossary entries (parallel). Resolve-or-skip + dedup by the
 * resolved Wikipedia title so two surface terms for the same page don't double up.
 */
export async function resolveGlossary(terms: string[]): Promise<GlossaryEntry[]> {
  const resolved = await Promise.all(terms.slice(0, MAX_TERMS).map((t) => summarize(t)))
  const out: GlossaryEntry[] = []
  const seen = new Set<string>()
  for (const entry of resolved) {
    if (!entry || seen.has(entry.title)) continue
    seen.add(entry.title)
    out.push(entry)
  }
  return out
}
