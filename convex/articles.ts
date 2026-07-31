import { v } from 'convex/values'
import { query, mutation } from './_generated/server'
import { getCurrentUser, requireCurrentUser } from './model/users'

/** The acting user's articles, newest first. Home reads [today, ...past]. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx)
    if (!user) return []
    return await ctx.db
      .query('articles')
      .withIndex('by_userId_and_createdAt', (q) => q.eq('userId', user._id))
      .order('desc')
      .take(30)
  },
})

/**
 * A single article by id, scoped to the acting user. Accepts a raw string and
 * normalizes it so a malformed URL id returns null instead of throwing a
 * validation error (which would white-screen the page). Returns null for
 * not-found, not-owned, and anonymous-preview (userId undefined) articles alike.
 */
export const get = query({
  args: { articleId: v.string() },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) return null
    const id = ctx.db.normalizeId('articles', args.articleId)
    if (!id) return null
    const article = await ctx.db.get('articles', id)
    if (!article || article.userId !== user._id) return null
    return article
  },
})

/**
 * A generated preview article by id — PUBLIC (no auth). Previews are meant to be
 * shared by URL, so anyone with the id can read one. A preview may be anonymous
 * (no userId) OR claimed into an account (the Seam sets userId but keeps
 * `source: 'preview'`) — both are returned, which is safe: an article doc holds
 * only generated content, no private profile data. Only `source: 'preview'`
 * rows are exposed, never a user's daily/deep-dive article.
 */
export const getPreview = query({
  args: { articleId: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId('articles', args.articleId)
    if (!id) return null
    const article = await ctx.db.get('articles', id)
    if (!article || article.source !== 'preview') return null
    return article
  },
})

export const markRead = mutation({
  args: { articleId: v.id('articles') },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx)
    const article = await ctx.db.get('articles', args.articleId)
    if (!article || article.userId !== user._id) {
      throw new Error('Article not found')
    }
    if (!article.readAt) {
      await ctx.db.patch('articles', article._id, { readAt: Date.now() })
    }
    return null
  },
})
