// Source-pack orchestration (architecture doc §5).
//
// Composes the grounding clients (sources.ts) into a role-tagged Snippet[] the
// generator composes FROM. 2-hop: hop 1 grounds the topic, hop 2 the chosen
// angle/connection (the "surprising link" is definitionally multi-hop). Pure
// (fetch only) — the Convex layer wraps this with the shared (topic, day) cache.

import { fetchWikipediaSummary, searchWikipedia, webSearch, type RawSource } from './sources'
import type { Snippet, SourceRole } from './grounding-policy'

function toSnippet(r: RawSource, role: SourceRole): Snippet {
  return { text: r.text, url: r.url, domain: r.domain, role }
}

export type SourcePackArgs = {
  topic: string
  angle?: string // hop-2 query target
  wikipediaTitle?: string // exact title if known (better than search)
  webSearch?: boolean // run the paid freshness/discovery hops
}

// Returns a diverse, role-tagged pack: a reference source (Wikipedia) plus, when
// web search is enabled, primary (topic) and contrarian (angle) snippets.
export async function gatherSourcePack(args: SourcePackArgs): Promise<Snippet[]> {
  const pack: Snippet[] = []

  // Reference layer — free, always.
  const summary = args.wikipediaTitle ? await fetchWikipediaSummary(args.wikipediaTitle) : null
  if (summary) {
    pack.push(toSnippet(summary, 'reference'))
  } else {
    const hits = await searchWikipedia(args.topic, 1)
    if (hits[0]) pack.push(toSnippet(hits[0], 'reference'))
  }

  // Freshness + discovery — paid, 2-hop.
  if (args.webSearch) {
    const hop1 = await webSearch(args.topic, 3)
    for (const r of hop1.slice(0, 2)) pack.push(toSnippet(r, 'primary'))
    if (args.angle) {
      const hop2 = await webSearch(args.angle, 3)
      for (const r of hop2.slice(0, 2)) pack.push(toSnippet(r, 'contrarian'))
    }
  }

  return pack
}
