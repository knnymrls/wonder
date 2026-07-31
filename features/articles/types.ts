export type ArticleVisualType =
  | 'timeline'
  | 'comparison_table'
  | 'causal_chain'
  | 'concept_map'

export type FeedbackReaction = 'loved' | 'meh' | 'not_for_me'
export type FeedbackReason = 'too_basic' | 'too_dense' | 'wrong_topic' | 'boring_angle'

export type ImageCategory =
  | 'history'
  | 'science'
  | 'culture'
  | 'ai'
  | 'psychology'
  | 'design'

/* ---- Structured visual data: one shape per ArticleVisualType ---- */

export type TimelineData = {
  events: { date: string; label: string; detail?: string }[]
}

export type ComparisonTableData = {
  columns: string[]
  rows: { label: string; cells: string[] }[]
}

export type CausalChainData = {
  steps: { cause: string; effect: string }[]
}

export type ConceptMapData = {
  nodes: { id: string; label: string }[]
  edges: { from: string; to: string; relation: string }[]
}

export type ArticleVisual =
  | { type: 'timeline'; data: TimelineData; caption?: string }
  | { type: 'comparison_table'; data: ComparisonTableData; caption?: string }
  | { type: 'causal_chain'; data: CausalChainData; caption?: string }
  | { type: 'concept_map'; data: ConceptMapData; caption?: string }

/* ---- Cover image (real photo with backstop to a deterministic cover) ---- */

export type ArticleCoverData = {
  /** Resolved cover photo. When absent, the renderer draws a deterministic backstop. */
  imageUrl?: string
  alt?: string
  /** Structured (not raw HTML) so the renderer never injects external markup. */
  attribution?: { text: string; href?: string }
  /**
   * Forward field for the image pipeline (architecture doc §8.5): keys the cover
   * fetch chain and the deterministic-cover palette. Not yet consumed by the
   * renderer — the backstop is topic-seeded today.
   */
  imageCategory?: ImageCategory
}

/* ---- Earned inline media (a real photo of a named entity, anchored inline) ---- */

export type InlineMedia = {
  imageUrl: string
  alt: string
  /** Structured (not raw HTML) so the renderer never injects external markup. */
  attribution?: { text: string; href?: string }
  /** Optional one-line context that the body doesn't already state. */
  caption?: string
  /** Intrinsic dimensions (when known) so the renderer reserves the aspect ratio. */
  width?: number
  height?: number
}

/* ---- Inline emphasis callouts (a key stat or a pull-quote) ---- */

export type Callout =
  | { type: 'stat'; text: string; label?: string }
  | { type: 'quote'; text: string }

/* ---- Glossary: key terms with a Wikipedia-style hover/tap preview ---- */

export type GlossaryEntry = {
  /** Surface term to match + underline at its first mention in the prose. */
  term: string
  /** Canonical Wikipedia title. */
  title: string
  /** 1-2 sentence summary shown in the preview card. */
  extract: string
  /** Optional thumbnail image. */
  thumbnail?: string
  /** Wikipedia page URL ("Read more"). */
  url: string
}

/* ---- A "go deeper" rabbit-hole thread offered on an article ---- */

export type ArticleThread = {
  label: string
  seedPrompt: string
}

export type GeneratedArticle = {
  id: string
  userId?: string
  title: string
  subtitle: string
  angle?: string
  topic: string
  tags: string[]
  readingTimeMinutes: number
  cover?: ArticleCoverData
  sections: Array<{
    heading?: string
    body: string
  }>
  visual?: ArticleVisual
  /**
   * Earned inline images resolved from the body's {{img: …}} tokens (real
   * licensed photos of named entities). Bodies carry {{media:K}} markers that
   * index into this array; the renderer interleaves them where they belong.
   */
  media?: InlineMedia[]
  /** Key terms with Wikipedia-style hover/tap previews (resolved server-side). */
  glossary?: GlossaryEntry[]
  /** 0-2 inline emphasis blocks (a striking stat or a pull-quote). */
  callouts?: Callout[]
  takeaways: string[]
  conversationSpark: string
  threads?: ArticleThread[]
  createdAt: number
  readAt?: number
  /** Passed the Chain-of-Verification fact-check (daily + deep-dive). */
  verified?: boolean
}
