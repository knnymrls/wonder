'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { ArticleReader } from '@/features/articles/article-reader'
import { toGeneratedArticle } from '@/features/articles/from-doc'
import { samplePreviewArticle } from '@/features/articles/sample'
import type { GeneratedArticle } from '@/features/articles/types'
import { PreviewCtaPill } from '@/components/preview-cta-pill'

export default function PreviewArticlePage() {
  return (
    <Suspense
      fallback={
        <div className="reading">
          <p className="meta">Loading your article…</p>
        </div>
      }
    >
      <PreviewArticle />
    </Suspense>
  )
}

function PreviewArticle() {
  const id = useSearchParams().get('id')
  const fetched = useQuery(api.articles.getPreview, id ? { articleId: id } : 'skip')

  // No id → the static example (landing's "Read the full example" link).
  // With id → the real generated preview (loading / not-found / ready).
  let article: GeneratedArticle | null
  if (!id) {
    article = samplePreviewArticle
  } else if (fetched === undefined) {
    return (
      <div className="reading">
        <p className="meta">Loading your article…</p>
      </div>
    )
  } else if (fetched === null) {
    return (
      <div className="reading stack" style={{ gap: 16 }}>
        <p className="body">That preview isn&rsquo;t available anymore.</p>
        <Link className="btn btn-ghost btn-sm" href="/#start" style={{ width: 'fit-content' }}>
          ‹ Generate a new one
        </Link>
      </div>
    )
  } else {
    article = toGeneratedArticle(fetched)
  }

  return (
    <>
      <div className="wa-page">
        <ArticleReader article={article} previewHref="/sign-up" />
      </div>
      <PreviewCtaPill />
    </>
  )
}
