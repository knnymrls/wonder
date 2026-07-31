// Cover helpers (architecture doc §8.5).
//
// The render side owns the actual deterministic-cover drawing (features/articles
// cover.tsx draws a backstop when no photo is present). This module's job is the
// generation-side decision: infer a category when the model didn't, and produce
// the ArticleCoverData the renderer needs for the no-photo case (imageUrl absent
// → renderer draws the backstop, keyed by imageCategory + topic).

import type { ArticleCoverData, ImageCategory } from '@/features/articles/types'

const CATEGORY_KEYWORDS: Record<ImageCategory, string[]> = {
  history: ['history', 'empire', 'war', 'ancient', 'colonial', 'century', 'dynasty', 'revolution'],
  science: ['science', 'physics', 'biology', 'chemistry', 'space', 'climate', 'genetics', 'quantum', 'neuro'],
  culture: ['culture', 'film', 'music', 'art', 'language', 'food', 'religion', 'literature', 'myth'],
  ai: ['ai', 'machine learning', 'model', 'algorithm', 'neural', 'agent', 'compute', 'software'],
  psychology: ['psychology', 'mind', 'behavior', 'cognition', 'emotion', 'bias', 'memory', 'habit'],
  design: ['design', 'architecture', 'typography', 'product', 'craft', 'aesthetic', 'building'],
}

// Best-effort category inference from topic + tags, used only when the model's
// imageIntent.imageCategory is missing. Defaults to 'culture' (the broadest).
export function inferImageCategory(topic: string, tags: readonly string[] = []): ImageCategory {
  const hay = [topic, ...tags].join(' ').toLowerCase()
  let best: ImageCategory = 'culture'
  let bestHits = 0
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS) as [ImageCategory, string[]][]) {
    const hits = words.reduce((n, w) => (hay.includes(w) ? n + 1 : n), 0)
    if (hits > bestHits) {
      bestHits = hits
      best = cat
    }
  }
  return best
}

// The no-photo cover: no imageUrl → the renderer draws its deterministic
// backstop (it owns the seed/palette), keyed by imageCategory + topic.
export function deterministicCover(topic: string, category: ImageCategory): ArticleCoverData {
  return { alt: topic, imageCategory: category }
}
