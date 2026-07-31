// Grounding policy (architecture doc §5).
//
// Decides HOW an article is grounded, given the chosen topic/angle. Retrieval is
// the idea engine, not just a fact-checker: we retrieve on most articles, before
// the angle is finalized, and reserve paid web search for the fact-sensitive and
// fresh minority. Pure policy/constants + cheap heuristics — the actual fetching
// lives in convex/internal/grounding.ts.

// Source tiers, cheapest-first. Wikipedia + Wikidata cover ~80% of topics for
// ~$0; paid neural search is the fresh/niche minority (§5).
export type GroundingSource = 'wikipedia' | 'wikidata' | 'brave' | 'exa' | 'owid' | 'worldbank'

// Verified 2026 per-query costs (USD). Brave is NO LONGER free (Feb 2026).
export const SEARCH_COST_USD: Record<'brave' | 'exa', number> = {
  brave: 0.005,
  exa: 0.007,
}

// Which retrieval depth a topic needs.
export type GroundingPlan = {
  // Always pull the free facts layer (Wikipedia/Wikidata) for texture + anchors.
  factsLayer: true
  // Run a paid web-search hop for freshness/discovery?
  webSearch: boolean
  // Add a 2nd hop targeting the angle/connection itself?
  secondHop: boolean
  // Numbers/dates must be anchored on a sourced value, not originated by search.
  requireAnchoredFacts: boolean
  // Contested → attributed framing + opposing-domain sources.
  requireAttributedFraming: boolean
  primary: GroundingSource
}

// Lightweight signals the phase-1 candidate carries.
export type TopicSignals = {
  factSensitive: boolean // current events, stats, records, prices, recent findings
  contested: boolean // politics, contested history/medicine, "what really caused X"
  numeric: boolean // the planned article/visual leans on numbers/trends
  niche: boolean // long-tail topic; the shared cache is likely cold
}

// Regex for checkable claims — used to catch `factSensitive` FALSE NEGATIVES:
// any article carrying a date/number/record/superlative gets a verification hop
// even if the classifier tagged it evergreen (§5/§9).
const CHECKABLE_CLAIM = /\b(\d{3,4}|\d+(\.\d+)?\s?(%|percent|million|billion|km|miles|years)|first|largest|oldest|fastest|highest|most|record)\b/i

export function hasCheckableClaim(text: string): boolean {
  return CHECKABLE_CLAIM.test(text)
}

// Decide the grounding plan for a topic. Default posture: retrieve on most
// articles (idea discovery), escalate depth for fact-sensitive/contested/niche.
export function planGrounding(signals: TopicSignals): GroundingPlan {
  const webSearch = signals.factSensitive || signals.niche || signals.contested
  return {
    factsLayer: true,
    webSearch,
    secondHop: webSearch, // 2-hop when we're paying for search anyway
    requireAnchoredFacts: signals.factSensitive || signals.numeric,
    requireAttributedFraming: signals.contested,
    primary: signals.numeric ? 'owid' : signals.factSensitive ? 'exa' : 'wikipedia',
  }
}

// Source-diversity target for the read-before-compose pack (§5): a reference
// source + a primary/expert source + a contrarian/adjacent one, so an article is
// never one-source regurgitation.
export type SourceRole = 'reference' | 'primary' | 'contrarian'
export const SOURCE_DIVERSITY_TARGET: readonly SourceRole[] = ['reference', 'primary', 'contrarian'] as const

// A retrieved snippet, tagged with its role for the diversity check.
export type Snippet = {
  text: string
  url: string
  domain: string
  role: SourceRole
}

// Corroboration must come from DISTINCT authoritative domains, not 2 correlated
// results (the old "≥2 snippets" guard manufactured false confidence, §5).
export function hasDistinctDomainCorroboration(snippets: readonly Snippet[], minDomains = 2): boolean {
  return new Set(snippets.map((s) => s.domain.toLowerCase())).size >= minDomains
}

// Does the pack meet the diversity target?
export function meetsDiversityTarget(snippets: readonly Snippet[]): boolean {
  const roles = new Set(snippets.map((s) => s.role))
  return SOURCE_DIVERSITY_TARGET.every((r) => roles.has(r))
}
