'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import type { Id } from '@/convex/_generated/dataModel'
import { ArticleReader } from '@/features/articles/article-reader'
import { toGeneratedArticle } from '@/features/articles/from-doc'
import { FeedbackControls } from '@/components/controls'
import { ShareButton } from '@/components/share-button'
import { track } from '@/lib/analytics'

export default function ArticleDetailPage() {
  const params = useParams<{ articleId: string }>()
  const articleId = params.articleId as Id<'articles'>
  const article = useQuery(api.articles.get, { articleId })
  const markRead = useMutation(api.articles.markRead)

  // One view event per article navigation (keyed on id, not the requeried doc).
  useEffect(() => {
    track('article_viewed', { articleId })
  }, [articleId])

  // Attribute the visit to its delivery channel when arriving from a notification
  // link (?src=email|sms|push) — the click-through side of the delivery funnel.
  // Also record which surface the link opened in: an "open in app" deep link
  // (?launch=app) lands in the installed PWA on platforms that capture links, and
  // the browser otherwise — `surface` lets us measure app-vs-browser open rates.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const src = params.get('src')
    if (!src) return
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      // iOS home-screen web apps don't match display-mode; they expose this flag.
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    track('notification_clicked', {
      articleId,
      channel: src,
      surface: standalone ? 'pwa' : 'browser',
      launch: params.get('launch') ?? undefined,
    })
  }, [articleId])

  // Fire article_completed once when the end-of-article feedback section scrolls
  // into view — the quantitative "finished reading" signal (read-through rate).
  // Depends on `article` so the observer attaches once the section actually
  // renders; the ref guards a single fire per article across reactive requeries.
  const endRef = useRef<HTMLElement | null>(null)
  const completedFor = useRef<string | null>(null)
  useEffect(() => {
    const el = endRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && completedFor.current !== articleId) {
          completedFor.current = articleId
          track('article_completed', { articleId })
        }
      },
      { threshold: 0.6 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [articleId, article])

  useEffect(() => {
    if (article && !article.readAt) {
      void markRead({ articleId })
    }
  }, [article, articleId, markRead])

  if (article === undefined) {
    return (
      <div className="reading">
        <p className="meta">Loading…</p>
      </div>
    )
  }

  if (article === null) {
    return (
      <div className="reading stack" style={{ gap: 16 }}>
        <p className="body">That article couldn&rsquo;t be found.</p>
        <Link href="/home" className="btn btn-ghost btn-sm">
          ‹ Back to Home
        </Link>
      </div>
    )
  }

  return (
    <div className="reading stack" style={{ gap: 28 }}>
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Link href="/home" className="navlink" style={{ marginLeft: -12 }}>
          ‹ Back
        </Link>
        <ShareButton title={article.title} label="Share ↗" />
      </div>

      <ArticleReader article={toGeneratedArticle(article)} />

      <hr className="divider" />

      <section ref={endRef} className="stack" style={{ gap: 12 }}>
        <p className="section-label">How was this one?</p>
        <FeedbackControls articleId={articleId} />
      </section>
    </div>
  )
}
