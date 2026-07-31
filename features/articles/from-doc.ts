import type { Doc } from '@/convex/_generated/dataModel'
import type { GeneratedArticle } from './types'

/** Map a stored Convex article document to the render model. */
export function toGeneratedArticle(doc: Doc<'articles'>): GeneratedArticle {
  return {
    id: doc._id,
    userId: doc.userId,
    title: doc.title,
    subtitle: doc.subtitle,
    angle: doc.angle,
    topic: doc.topic,
    tags: doc.tags,
    readingTimeMinutes: doc.readingTimeMinutes,
    cover: doc.cover,
    sections: doc.sections,
    visual: doc.visual,
    media: doc.media,
    glossary: doc.glossary,
    callouts: doc.callouts,
    takeaways: doc.takeaways,
    conversationSpark: doc.conversationSpark,
    threads: doc.threads,
    createdAt: doc.createdAt,
    readAt: doc.readAt,
    verified: doc.verified,
  }
}
