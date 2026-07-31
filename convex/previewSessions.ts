import { v } from 'convex/values'
import { internalMutation } from './_generated/server'

/**
 * Link an anonymous preview to its device so the Seam can claim it at account
 * creation. Called from the `generatePreview` action right after the article is
 * persisted. Internal-only — the public action is the sole entry point, and it
 * has already rate-limited + validated the input.
 *
 * One row per generated preview (a device that generates several previews gets
 * several rows; the claim re-owns each unconverted one). No `anonymousId` means
 * the preview can never be claimed, so the caller skips recording entirely.
 */
export const recordSession = internalMutation({
  args: {
    anonymousId: v.string(),
    originalPrompt: v.string(),
    selectedInterests: v.array(v.string()),
    generatedArticleId: v.id('articles'),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert('previewSessions', {
      anonymousId: args.anonymousId,
      originalPrompt: args.originalPrompt,
      selectedInterests: args.selectedInterests,
      generatedArticleId: args.generatedArticleId,
    })
  },
})
