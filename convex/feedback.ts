import { v } from 'convex/values'
import { query, mutation } from './_generated/server'
import { feedbackReaction, feedbackReason } from './validators'
import { getCurrentUser, requireCurrentUser } from './model/users'
import type { Doc } from './_generated/dataModel'

export type FeedbackState = {
  reaction: 'loved' | 'meh' | 'not_for_me'
  reason?: 'too_basic' | 'too_dense' | 'wrong_topic' | 'boring_angle'
}

/** Map a legacy single-axis rating onto the reaction+reason model (read-only). */
export function fromLegacy(row: Doc<'feedback'>): FeedbackState | null {
  if (row.reaction) return { reaction: row.reaction, reason: row.reason }
  switch (row.rating) {
    case 'more_like_this':
      return { reaction: 'loved' }
    case 'less_like_this':
      return { reaction: 'not_for_me' }
    case 'too_easy':
      return { reaction: 'meh', reason: 'too_basic' }
    case 'too_deep':
      return { reaction: 'meh', reason: 'too_dense' }
    default:
      return null
  }
}

/** The acting user's current reaction + reason for an article, if any. */
export const getForArticle = query({
  args: { articleId: v.id('articles') },
  handler: async (ctx, args): Promise<FeedbackState | null> => {
    const user = await getCurrentUser(ctx)
    if (!user) return null
    const existing = await ctx.db
      .query('feedback')
      .withIndex('by_userId_and_articleId', (q) =>
        q.eq('userId', user._id).eq('articleId', args.articleId),
      )
      .unique()
    return existing ? fromLegacy(existing) : null
  },
})

/**
 * Upsert the acting user's feedback for an article (one per article). `reaction`
 * is the primary signal; `reason` is the optional diagnostic on a lukewarm/
 * negative reaction. Clears any legacy `rating` so reads are unambiguous.
 */
export const submit = mutation({
  args: {
    articleId: v.id('articles'),
    reaction: feedbackReaction,
    reason: v.optional(feedbackReason),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    // Ownership check — only rate your own articles (parity with markRead).
    const article = await ctx.db.get('articles', args.articleId)
    if (!article || article.userId !== user._id) {
      throw new Error('Article not found')
    }
    // A positive reaction carries no reason; keep the row consistent.
    const reason = args.reaction === 'loved' ? undefined : args.reason
    const existing = await ctx.db
      .query('feedback')
      .withIndex('by_userId_and_articleId', (q) =>
        q.eq('userId', user._id).eq('articleId', args.articleId),
      )
      .unique()
    if (existing) {
      await ctx.db.patch('feedback', existing._id, {
        reaction: args.reaction,
        reason,
        rating: undefined,
      })
    } else {
      await ctx.db.insert('feedback', {
        userId: user._id,
        articleId: args.articleId,
        reaction: args.reaction,
        reason,
      })
    }
    return null
  },
})
