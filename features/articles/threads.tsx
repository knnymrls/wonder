'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAction } from 'convex/react'
import { api } from '@/convex/_generated/api'
import type { Id } from '@/convex/_generated/dataModel'
import type { ArticleThread } from '@/features/articles/types'
import { track } from '@/lib/analytics'
import { useEntitlement } from '@/components/use-entitlement'

/**
 * "Go deeper" rabbit-hole offers. Tapping one runs a metered deep-dive
 * generation on the parent article + thread, then opens the new article.
 *
 * `previewHref` mode (signed-out preview): show the same offers as a teaser so a
 * prospect sees the rabbit-hole capability, but tapping any routes into signup
 * instead of generating (anonymous users can't deep-dive). It's a value demo +
 * conversion hook.
 */
export function Threads({
  threads,
  parentArticleId,
  previewHref,
}: {
  threads: ArticleThread[]
  parentArticleId?: string
  previewHref?: string
}) {
  const router = useRouter()
  const deepDive = useAction(api.generation.generateDeepDive)
  const entitlement = useEntitlement()
  const [pending, setPending] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (threads.length === 0) return null

  if (previewHref) {
    return (
      <section className="stack" style={{ gap: 12 }}>
        <p className="section-label">Go deeper</p>
        <div className="threads">
          {threads.map((thread) => (
            <Link
              key={thread.label}
              href={previewHref}
              className="thread"
              onClick={() => track('preview_deepdive_clicked')}
            >
              <span className="body" style={{ margin: 0, fontWeight: 550 }}>
                {thread.label}
              </span>
              <span className="thread-go" aria-hidden="true">
                →
              </span>
            </Link>
          ))}
        </div>
        <p className="meta">Create a free account to follow any rabbit hole.</p>
      </section>
    )
  }

  async function go(index: number) {
    if (!parentArticleId || pending !== null) return
    if (entitlement?.state === 'expired') {
      router.push('/paywall')
      return
    }
    setPending(index)
    setError(null)
    track('rabbit_hole_opened', { threadIndex: index })
    try {
      const { articleId } = await deepDive({
        parentArticleId: parentArticleId as Id<'articles'>,
        threadIndex: index,
      })
      router.push(`/article/${articleId}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not go deeper')
      setPending(null)
    }
  }

  return (
    <section className="stack" style={{ gap: 12 }}>
      <p className="section-label">Go deeper</p>
      <div className="threads">
        {threads.map((thread, index) => (
          <button
            key={thread.label}
            type="button"
            className="thread"
            disabled={pending !== null || !parentArticleId}
            onClick={() => go(index)}
          >
            <span className="body" style={{ margin: 0, fontWeight: 550 }}>
              {thread.label}
            </span>
            <span className="thread-go" aria-hidden="true">
              {pending === index ? '…' : '→'}
            </span>
          </button>
        ))}
      </div>
      {error ? <p className="meta">{error}</p> : null}
    </section>
  )
}
