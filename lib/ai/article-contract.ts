// Article generation contract — the AI-side seam (architecture doc §8).
//
// OWNERSHIP: the reading workstream owns the RENDER model (GeneratedArticle and
// its visual/cover/thread shapes in features/articles/types.ts). This file owns
// GENERATION: what the agent consumes (ArticleGenerationInput) and emits
// (ArticleGenerationOutput). The output reuses the render types directly and
// maps onto GeneratedArticle via `toGeneratedArticle`, so the handoff is
// compiler-enforced — if the render model changes, this file fails to compile.

import type {
  ArticleVisual,
  ArticleThread,
  ArticleCoverData,
  ImageCategory,
  InlineMedia,
  GeneratedArticle,
} from '@/features/articles/types'
import type { CuriosityMode, DepthPreference } from '@/features/profile/types'

export const ARTICLE_CONTRACT_VERSION = 1

export type ArticleSource = 'preview' | 'daily' | 'deep_dive'

export type ArticleGenerationInput = {
  userId?: string
  source: ArticleSource
  originalPrompt?: string
  interests: string[]
  avoidTopics: string[]
  depthPreference: DepthPreference
  curiosityMode: CuriosityMode
  topicMix: {
    direct: number
    adjacent: number
    wild: number
  }
}

// What the model emits for cover resolution — INTENT, not a resolved cover. The
// backend turns this into an ArticleCoverData via the fetch chain (§8.5).
export type ArticleImageIntent = {
  imageQuery: string // 2-4 word visual noun phrase — the depictable subject, NOT the title
  wikipediaTitle?: string // exact article title if the topic maps to one
  depictable: boolean // is there a concrete real-world subject worth a photo?
  imageCategory: ImageCategory // keys the cover fetch chain + deterministic palette
}

// The exact shape the model must emit (validated by Zod on the backend). The
// `visual`/`threads` fields reuse the render model's types so the output drops
// straight into GeneratedArticle with no translation layer.
export type ArticleGenerationOutput = {
  title: string
  subtitle: string
  topic: string
  angle: string // retrieval-grounded non-median lens (§6)
  sourceDetail: string // the specific retrieved detail that sparked the angle
  contested: boolean // true -> attributed framing required (§5/§9)
  tags: string[]
  readingTimeMinutes: number
  sections: Array<{ heading?: string; body: string }>
  visual?: ArticleVisual
  takeaways: string[] // exactly 3 (PRD); enforced in the Zod validator
  conversationSpark: string
  threads: ArticleThread[] // 2-3 suggested rabbit holes (paid "go deeper")
  imageIntent: ArticleImageIntent
  emailSubject: string // delivery; ≤ ~60 chars
  smsPreview: string // delivery; ≤160 chars (Zod). GSM-7 normalization at the delivery layer.
}

// Persistence/resolution fields added when an article is stored — supplied by
// the backend, not the model.
export type ArticlePersistence = {
  id: string
  userId?: string
  cover?: ArticleCoverData
  // Resolved inline images (from the body's {{img:…}} tokens); backend-supplied.
  media?: InlineMedia[]
  createdAt: number
  readAt?: number
}

// The handshake: map a generated article + its persistence metadata onto the
// render model the reading experience consumes. Compiler-enforced — a drift in
// either contract surfaces here as a type error.
export function toGeneratedArticle(
  out: ArticleGenerationOutput,
  meta: ArticlePersistence,
): GeneratedArticle {
  return {
    id: meta.id,
    userId: meta.userId,
    title: out.title,
    subtitle: out.subtitle,
    angle: out.angle,
    topic: out.topic,
    tags: out.tags,
    readingTimeMinutes: out.readingTimeMinutes,
    cover: meta.cover,
    sections: out.sections,
    visual: out.visual,
    media: meta.media,
    takeaways: out.takeaways,
    conversationSpark: out.conversationSpark,
    threads: out.threads,
    createdAt: meta.createdAt,
    readAt: meta.readAt,
  }
}
