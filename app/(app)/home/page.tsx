'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useAction, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import type { Doc } from '@/convex/_generated/dataModel'
import type { ArticleCoverData } from '@/features/articles/types'
import { DeterministicCover } from '@/features/articles/cover'
import { streakDays } from '@/features/articles/stats'
import { useEntitlement } from '@/components/use-entitlement'
import { Paywall } from '@/components/paywall'

type ArticleRow = Doc<'articles'>

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

function formatCardDate(ms: number) {
  const d = new Date(ms)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

/** Streak + lifetime count. Keep it compact: the stat line is the signal. */
function StreakLine({ articles }: { articles: { createdAt: number }[] }) {
  const count = articles.length
  const streak = streakDays(articles)
  const explored = `${count} rabbit hole${count === 1 ? '' : 's'} explored`
  return (
    <p className="text-sm text-ink/55">
      {streak > 1 ? (
        <>
          <span className="font-semibold text-coral">🔥 {streak}-day streak</span>
          <span className="text-ink/30"> · </span>
        </>
      ) : null}
      {explored}
    </p>
  )
}

export default function HomePage() {
  const articles = useQuery(api.articles.list)
  const entitlement = useEntitlement()
  const expired = entitlement?.state === 'expired'

  // Stripe redirects back with ?subscribed=1 — just strip it so a refresh is
  // clean. The conversion itself is captured server-side (subscription_started,
  // with the price variant) from the Stripe webhook, which is reliable even if
  // the user closes the tab before this redirect.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('subscribed') !== '1') return
    params.delete('subscribed')
    const qs = params.toString()
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname)
  }, [])

  return (
    <div className="flex-1 bg-cream">
      <div className="mx-auto flex w-full max-w-[684px] flex-col gap-9 px-6 pb-28 pt-8">
        <header className="flex flex-col gap-1.5">
          {/* Greeting depends on the viewer's local time, which the server can't
              know — suppress the expected SSR/client text difference. */}
          <h1
            className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-plum sm:text-[32px]"
            suppressHydrationWarning
          >
            {greeting()}
          </h1>
          {articles && articles.length > 0 ? (
            <StreakLine articles={articles} />
          ) : null}
        </header>

        {articles === undefined ? (
          <p className="text-sm text-ink/50">Loading…</p>
        ) : expired ? (
          <>
            <Paywall inline />
            {articles.length > 0 ? (
              <Section label="Your rabbit holes">
                <PastGrid items={articles} />
              </Section>
            ) : null}
          </>
        ) : articles.length === 0 ? (
          <EmptyHome />
        ) : (
          <Feed today={articles[0]} past={articles.slice(1)} />
        )}
      </div>
    </div>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5">
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink/40">
        {label}
      </p>
      {children}
    </section>
  )
}

/** Cover image with the deterministic dreamy-sky backstop when there's no photo. */
function FeedCover({
  cover,
  seed,
  className = '',
}: {
  cover?: ArticleCoverData
  seed: string
  className?: string
}) {
  return (
    <div
      className={`w-full overflow-hidden rounded-[20px] bg-fill [&_svg]:block [&_svg]:size-full ${className}`}
    >
      {cover?.imageUrl ? (
        <img
          src={cover.imageUrl}
          alt={cover.alt ?? ''}
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <DeterministicCover seed={seed} />
      )}
    </div>
  )
}

function Feed({ today, past }: { today: ArticleRow; past: ArticleRow[] }) {
  return (
    <>
      <Section label="Today">
        <Link
          href={`/article/${today._id}`}
          className="group flex flex-col gap-4 rounded-3xl bg-white p-5 transition-transform duration-200 hover:-translate-y-0.5"
        >
          <FeedCover cover={today.cover} seed={today.topic} className="aspect-[16/9]" />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              {!today.readAt ? <span className="size-2 rounded-full bg-coral" /> : null}
              <span className="font-semibold uppercase tracking-[0.08em] text-coral">
                {today.readAt ? 'Read' : 'New'}
              </span>
              <span className="text-ink/30">·</span>
              <span className="font-medium text-ink/50">{formatCardDate(today.createdAt)}</span>
              <span className="text-ink/30">·</span>
              <span className="text-ink/50">{today.readingTimeMinutes} min read</span>
            </div>
            <h2 className="text-[22px] font-medium leading-tight tracking-[-0.01em] text-ink">
              {today.title}
            </h2>
            <p className="line-clamp-2 text-base leading-relaxed text-ink/70">
              {today.subtitle}
            </p>
          </div>
        </Link>
      </Section>

      {past.length > 0 ? (
        <Section label="Past rabbit holes">
          <PastGrid items={past} />
        </Section>
      ) : null}
    </>
  )
}

function PastGrid({ items }: { items: ArticleRow[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {items.map((item) => (
        <Link
          key={item._id}
          href={`/article/${item._id}`}
          className="group flex flex-col gap-3 rounded-3xl bg-white p-4 transition-transform duration-200 hover:-translate-y-0.5"
        >
          <FeedCover cover={item.cover} seed={item.topic} className="aspect-[16/9]" />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              {!item.readAt ? <span className="size-1.5 rounded-full bg-coral" /> : null}
              <span className="font-semibold uppercase tracking-[0.08em] text-coral">
                {item.readAt ? 'Read' : 'Unread'}
              </span>
              <span className="text-ink/30">·</span>
              <span className="font-medium text-ink/50">{formatCardDate(item.createdAt)}</span>
              <span className="text-ink/30">·</span>
              <span className="text-ink/45">{item.readingTimeMinutes} min</span>
            </div>
            <h3 className="line-clamp-2 text-[17px] font-medium leading-snug text-ink">
              {item.title}
            </h3>
            <p className="line-clamp-2 text-sm leading-relaxed text-ink/65">
              {item.subtitle}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5" aria-label="Article tags">
              {(item.tags.length ? item.tags : [item.topic]).slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-[#fff0e6] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.06em] text-coral"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </Link>
      ))}
    </div>
  )
}

function EmptyHome() {
  const generate = useAction(api.dailyTrigger.requestDailyArticle)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function go() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      // On success the reactive articles query repopulates and this unmounts.
      const result = await generate()
      // null now means only one thing: no learning profile yet (onboarding
      // incomplete). Generation otherwise always returns an article — the
      // novelty-skip path is gone. Point them at setting up interests.
      if (result === null) {
        setError('Add a few interests in Preferences, then generate your first wonder.')
        setPending(false)
      }
    } catch {
      // A genuine generation failure — keep it friendly + retryable (the button
      // re-renders), never a raw error string.
      setError('That didn’t go through — give it another tap.')
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-5 rounded-3xl bg-white p-6">
      <div className="flex flex-col gap-2">
        <p className="text-lg font-medium text-ink">
          {pending ? 'Building your first rabbit hole…' : 'No wonders yet'}
        </p>
        <p className="text-sm leading-relaxed text-ink/60">
          {pending
            ? 'This takes a few seconds. It’ll appear here automatically.'
            : 'Tune your interests in Preferences, then generate today’s wonder.'}
        </p>
      </div>
      {!pending ? (
        <button
          type="button"
          onClick={go}
          className="inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[0.95rem] font-semibold text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97]"
        >
          Generate today’s wonder →
        </button>
      ) : null}
      {error ? <p className="text-sm text-ink/55">{error}</p> : null}
    </div>
  )
}
