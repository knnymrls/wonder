// Grounding source clients (architecture doc §5).
//
// Thin, defensive fetch wrappers — each returns RawSource[] (or null) and never
// throws; a dead source degrades to "no result" rather than failing the article.
// Role tagging (reference/primary/contrarian) is assigned by the orchestrator
// (convex/internal/grounding.ts), not here. Wikipedia/Wikidata are keyless;
// web search reads BRAVE_API_KEY or EXA_API_KEY from the environment.

export type RawSource = {
  title: string
  text: string
  url: string
  domain: string
}

// Descriptive UA is REQUIRED by Wikimedia policy — generic UAs get blocked.
const USER_AGENT = 'Wonder/1.0 (https://joinfindu.com; wilson@joinfindu.com)'

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
}

async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...headers } })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

// --- Wikipedia (free facts layer) ------------------------------------------

type WikiSummary = {
  extract?: string
  title?: string
  content_urls?: { desktop?: { page?: string } }
}

export async function fetchWikipediaSummary(title: string): Promise<RawSource | null> {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`
  const data = await getJson<WikiSummary>(url)
  if (!data?.extract) return null
  return {
    title: data.title ?? title,
    text: data.extract,
    url: data.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    domain: 'en.wikipedia.org',
  }
}

type WikiSearch = {
  pages?: Array<{ title?: string; excerpt?: string; description?: string; key?: string }>
}

export async function searchWikipedia(query: string, limit = 3): Promise<RawSource[]> {
  const url = `https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(query)}&limit=${limit}`
  const data = await getJson<WikiSearch>(url)
  return (data?.pages ?? []).map((p) => ({
    title: p.title ?? '',
    text: stripHtml(p.excerpt ?? p.description ?? ''),
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.key ?? p.title ?? '')}`,
    domain: 'en.wikipedia.org',
  }))
}

// --- Wikidata (structured facts) -------------------------------------------
// Thin client only. The caller (convex/internal/grounding.ts) MUST wrap this in
// the shared (topicKey, day) cache — never call it live per-article at scale
// (WDQS rate-limits hard and bans abusive clients).

type SparqlResp = { results?: { bindings?: Array<Record<string, { value?: string }>> } }

export async function wikidataSparql(query: string): Promise<Record<string, string | undefined>[]> {
  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`
  const data = await getJson<SparqlResp>(url, { Accept: 'application/sparql-results+json' })
  return (data?.results?.bindings ?? []).map((b) => {
    const row: Record<string, string | undefined> = {}
    for (const k of Object.keys(b)) row[k] = b[k]?.value
    return row
  })
}

// --- Web search (fresh/niche; Brave or Exa) --------------------------------

type BraveResp = { web?: { results?: Array<{ title?: string; description?: string; url?: string }> } }

export async function braveSearch(query: string, count = 5): Promise<RawSource[]> {
  const key = process.env.BRAVE_API_KEY
  if (!key) return []
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`
  const data = await getJson<BraveResp>(url, { 'X-Subscription-Token': key, Accept: 'application/json' })
  return (data?.web?.results ?? []).map((r) => ({
    title: r.title ?? '',
    text: stripHtml(r.description ?? ''),
    url: r.url ?? '',
    domain: domainOf(r.url ?? ''),
  }))
}

type ExaResp = { results?: Array<{ title?: string; text?: string; snippet?: string; url?: string }> }

export async function exaSearch(query: string, numResults = 5): Promise<RawSource[]> {
  const key = process.env.EXA_API_KEY
  if (!key) return []
  try {
    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, numResults, contents: { text: { maxCharacters: 800 } } }),
    })
    if (!res.ok) return []
    const data = (await res.json()) as ExaResp
    return (data.results ?? []).map((r) => ({
      title: r.title ?? '',
      text: stripHtml(r.text ?? r.snippet ?? ''),
      url: r.url ?? '',
      domain: domainOf(r.url ?? ''),
    }))
  } catch {
    return []
  }
}

// Prefer Exa (bundled content, better niche recall) when configured, else Brave.
export async function webSearch(query: string, count = 5): Promise<RawSource[]> {
  if (process.env.EXA_API_KEY) return exaSearch(query, count)
  if (process.env.BRAVE_API_KEY) return braveSearch(query, count)
  return []
}
