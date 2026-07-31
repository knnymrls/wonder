import { v } from 'convex/values'

/**
 * Validator for the WRITABLE content of an `articles` document — the generated
 * article plus generation metadata, minus the system/ownership/timestamp fields
 * (`userId`, `createdAt`, `readAt`, `_id`, `_creationTime`) which the store
 * mutation supplies. Mirrors the `articles` table shape in ../schema.ts so a
 * validated generation output inserts without translation.
 */

const imageCategory = v.union(
  v.literal('history'),
  v.literal('science'),
  v.literal('culture'),
  v.literal('ai'),
  v.literal('psychology'),
  v.literal('design'),
)

const articleVisual = v.union(
  v.object({
    type: v.literal('timeline'),
    caption: v.optional(v.string()),
    data: v.object({
      events: v.array(
        v.object({ date: v.string(), label: v.string(), detail: v.optional(v.string()) }),
      ),
    }),
  }),
  v.object({
    type: v.literal('comparison_table'),
    caption: v.optional(v.string()),
    data: v.object({
      columns: v.array(v.string()),
      rows: v.array(v.object({ label: v.string(), cells: v.array(v.string()) })),
    }),
  }),
  v.object({
    type: v.literal('causal_chain'),
    caption: v.optional(v.string()),
    data: v.object({
      steps: v.array(v.object({ cause: v.string(), effect: v.string() })),
    }),
  }),
  v.object({
    type: v.literal('concept_map'),
    caption: v.optional(v.string()),
    data: v.object({
      nodes: v.array(v.object({ id: v.string(), label: v.string() })),
      edges: v.array(v.object({ from: v.string(), to: v.string(), relation: v.string() })),
    }),
  }),
)

// Sub-validators are exported so the deferred-media patch mutation
// (generation.patchArticleMedia) can validate exactly the fields it rewrites
// without re-declaring their shapes.
export const articleCover = v.object({
  imageUrl: v.optional(v.string()),
  alt: v.optional(v.string()),
  attribution: v.optional(v.object({ text: v.string(), href: v.optional(v.string()) })),
  imageCategory: v.optional(imageCategory),
})

export const articleSections = v.array(
  v.object({ heading: v.optional(v.string()), body: v.string() }),
)

export const articleMedia = v.array(
  v.object({
    imageUrl: v.string(),
    alt: v.string(),
    attribution: v.optional(v.object({ text: v.string(), href: v.optional(v.string()) })),
    caption: v.optional(v.string()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
  }),
)

export const articleGlossary = v.array(
  v.object({
    term: v.string(),
    title: v.string(),
    extract: v.string(),
    thumbnail: v.optional(v.string()),
    url: v.string(),
  }),
)

export const articleCallouts = v.array(
  v.union(
    v.object({ type: v.literal('stat'), text: v.string(), label: v.optional(v.string()) }),
    v.object({ type: v.literal('quote'), text: v.string() }),
  ),
)

export const articleContent = v.object({
  source: v.union(v.literal('preview'), v.literal('daily'), v.literal('deep_dive')),
  parentArticleId: v.optional(v.id('articles')),
  title: v.string(),
  subtitle: v.string(),
  angle: v.optional(v.string()),
  topic: v.string(),
  tags: v.array(v.string()),
  readingTimeMinutes: v.number(),
  cover: v.optional(articleCover),
  sections: articleSections,
  visual: v.optional(articleVisual),
  media: v.optional(articleMedia),
  glossary: v.optional(articleGlossary),
  callouts: v.optional(articleCallouts),
  takeaways: v.array(v.string()),
  conversationSpark: v.string(),
  threads: v.optional(v.array(v.object({ label: v.string(), seedPrompt: v.string() }))),
  // Generation metadata.
  generationModel: v.optional(v.string()),
  generationCostEstimate: v.optional(v.number()),
  deliveredTier: v.optional(v.string()),
  promptVersion: v.optional(v.string()),
  sourceDetail: v.optional(v.string()),
  factSensitive: v.optional(v.boolean()),
  contested: v.optional(v.boolean()),
  slot: v.optional(v.union(v.literal('direct'), v.literal('adjacent'), v.literal('wild'))),
  embedding: v.optional(v.array(v.float64())),
})
