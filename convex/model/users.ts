import type { QueryCtx, MutationCtx } from '../_generated/server'
import type { Doc } from '../_generated/dataModel'

/**
 * Resolve the acting user from the verified Clerk identity, or null if the
 * request is unauthenticated. There is NO dev/anonymous fallback — callers must
 * treat null as "not signed in" (queries return empty; mutations use
 * requireCurrentUser to throw). Do NOT add a fallback that returns a default
 * user — it would silently expose every authed endpoint to anonymous callers.
 */
export async function getCurrentUser(
  ctx: QueryCtx | MutationCtx,
): Promise<Doc<'users'> | null> {
  const identity = await ctx.auth.getUserIdentity()
  if (!identity) return null
  return await ctx.db
    .query('users')
    .withIndex('by_tokenIdentifier', (q) =>
      q.eq('tokenIdentifier', identity.tokenIdentifier),
    )
    .unique()
}

export async function requireCurrentUser(
  ctx: QueryCtx | MutationCtx,
): Promise<Doc<'users'>> {
  const user = await getCurrentUser(ctx)
  if (!user) throw new Error('Not authenticated')
  return user
}
