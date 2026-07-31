import type { ReactNode } from 'react'
import type {
  ArticleVisual,
  Callout,
  GeneratedArticle,
  GlossaryEntry,
  InlineMedia,
} from '@/features/articles/types'
import { ArticleCover } from './cover'
import { ArticleVisualBlock } from './visuals'
import { GlossaryTerm } from './glossary-term'
import { Threads } from './threads'

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function termRegExp(term: string): RegExp {
  // Unicode-aware boundaries (accented names like "François" match correctly).
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'iu')
}

/**
 * Assign each glossary term to the FIRST section that mentions it, so a term links
 * exactly once per article. PURE (no external state) — safe to call during render,
 * unlike mutating a set shared across components (which React StrictMode double-
 * renders pre-fill, the bug this replaces).
 */
function assignTermsToSections(
  sections: GeneratedArticle['sections'],
  glossary: GlossaryEntry[] | undefined,
): Map<number, GlossaryEntry[]> {
  const out = new Map<number, GlossaryEntry[]>()
  if (!glossary?.length) return out
  const claimed = new Set<string>()
  sections.forEach((section, i) => {
    const here: GlossaryEntry[] = []
    for (const g of glossary) {
      if (claimed.has(g.title)) continue
      if (termRegExp(g.term).test(section.body)) {
        here.push(g)
        claimed.add(g.title)
      }
    }
    if (here.length) out.set(i, here)
  })
  return out
}

/**
 * Wrap the first occurrence of each of THIS section's terms with a preview. `used`
 * is created fresh inside SectionBody (per render), so there's no cross-component
 * shared mutation. Recurses on the remainder so multiple terms get wrapped.
 */
function linkifyTerms(text: string, terms: GlossaryEntry[], used: Set<string>): ReactNode {
  const candidates = terms.filter((g) => !used.has(g.title))
  if (!candidates.length) return text

  let best: { entry: GlossaryEntry; index: number; matched: string } | null = null
  for (const entry of candidates) {
    const m = termRegExp(entry.term).exec(text)
    if (m && (best === null || m.index < best.index)) {
      best = { entry, index: m.index, matched: m[0] }
    }
  }
  if (!best) return text

  used.add(best.entry.title)
  const end = best.index + best.matched.length
  return (
    <>
      {text.slice(0, best.index)}
      <GlossaryTerm entry={best.entry}>{best.matched}</GlossaryTerm>
      {linkifyTerms(text.slice(end), terms, used)}
    </>
  )
}

// The notable words a structured visual is "about" — used to place it next to the
// section it illustrates instead of dumping it after the whole article.
function visualKeywords(v: ArticleVisual): string[] {
  const parts: string[] = [v.caption ?? '']
  if (v.type === 'timeline') v.data.events.forEach((e) => parts.push(e.label, e.detail ?? ''))
  else if (v.type === 'comparison_table') {
    parts.push(...v.data.columns)
    v.data.rows.forEach((r) => parts.push(r.label))
  } else if (v.type === 'causal_chain') v.data.steps.forEach((s) => parts.push(s.cause, s.effect))
  else if (v.type === 'concept_map') v.data.nodes.forEach((n) => parts.push(n.label))
  return [...new Set(parts.join(' ').toLowerCase().split(/\W+/).filter((w) => w.length > 4))]
}

// Assign each callout to the first section whose prose contains it (so it renders
// next to the passage it emphasizes). Pure — claimed indices are local.
function assignCalloutsToSections(
  sections: GeneratedArticle['sections'],
  callouts: Callout[] | undefined,
): Map<number, Callout[]> {
  const out = new Map<number, Callout[]>()
  if (!callouts?.length) return out
  const claimed = new Set<number>()
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
  sections.forEach((section, i) => {
    const body = norm(section.body)
    const here: Callout[] = []
    callouts.forEach((c, ci) => {
      if (claimed.has(ci)) return
      // Match the callout text (a quote can drift in punctuation, so use a prefix).
      const probe = norm(c.text).slice(0, 50)
      if (probe && body.includes(probe)) {
        here.push(c)
        claimed.add(ci)
      }
    })
    if (here.length) out.set(i, here)
  })
  return out
}

function CalloutBlock({ callout }: { callout: Callout }) {
  if (callout.type === 'stat') {
    return (
      <div className="wa-callout wa-callout-stat">
        <span className="wa-callout-num">{callout.text}</span>
        {callout.label ? <span className="wa-callout-label">{callout.label}</span> : null}
      </div>
    )
  }
  return <blockquote className="wa-callout wa-callout-quote">{callout.text}</blockquote>
}

// Index of the section the visual best illustrates (most keyword overlap), or -1.
function bestSectionForVisual(
  sections: GeneratedArticle['sections'],
  v: ArticleVisual,
): number {
  const kws = visualKeywords(v)
  let best = -1
  let bestScore = 0
  sections.forEach((s, i) => {
    const body = s.body.toLowerCase()
    const score = kws.reduce((n, kw) => n + (body.includes(kw) ? 1 : 0), 0)
    if (score > bestScore) {
      bestScore = score
      best = i
    }
  })
  return best
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function formatDate(ms: number): string {
  const d = new Date(ms)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}

// Whitespace-tolerant so a marker written as `{{media: 0}}` still matches.
const MEDIA_MARKER = /^\{\{\s*media\s*:\s*(\d+)\s*\}\}$/
// Any leftover token from an older generation ({{img: …}} or an inline/unmatched
// {{media:…}}) — stripped from prose so a raw token is never shown to the reader.
const STRAY_TOKEN = /\{\{\s*(?:img|media)\s*:[^}]*\}\}/gi

function InlineFigure({ media }: { media: InlineMedia }) {
  return (
    <figure className="wa-figure">
      {/* width/height reserve the aspect ratio (no layout shift); the CSS keeps
          width:100% height:auto. Article images load eagerly (1-2, above-ish the
          fold) so they don't pop in only after the reader scrolls to them. */}
      <img
        className="wa-figure-img"
        src={media.imageUrl}
        alt={media.alt}
        width={media.width}
        height={media.height}
        decoding="async"
      />
      {media.caption || media.attribution ? (
        <figcaption className="wa-figcaption">
          {media.caption ? <span>{media.caption}</span> : null}
          {media.attribution ? (
            <span className="wa-figattr">{media.attribution.text}</span>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  )
}

// Render a section body: text paragraphs, plus any {{media:K}} marker (its own
// block) interleaved as the resolved inline image where the writer anchored it.
function SectionBody({
  body,
  media,
  terms,
}: {
  body: string
  media?: InlineMedia[]
  terms: GlossaryEntry[]
}) {
  const blocks = body.split(/\n\n+/).map((b) => b.trim()).filter(Boolean)
  // Local to this section + recreated each render — pure, so StrictMode's double
  // render can't leave it pre-filled. Tracks within-section first occurrence.
  const used = new Set<string>()
  return (
    <>
      {blocks.map((block, index) => {
        const m = block.match(MEDIA_MARKER)
        if (m) {
          // A media marker renders its image; an unmatched marker (out of bounds)
          // collapses to nothing, never showing literal "{{media:N}}" text.
          const item = media?.[Number(m[1])]
          return item ? <InlineFigure key={index} media={item} /> : null
        }
        // Strip any stray token from old data, then underline glossary terms.
        const text = block.replace(STRAY_TOKEN, '').replace(/\s{2,}/g, ' ').trim()
        return text ? <p key={index}>{linkifyTerms(text, terms, used)}</p> : null
      })}
    </>
  )
}

export function ArticleReader({
  article,
  showThreads = true,
  previewHref,
}: {
  article: GeneratedArticle
  showThreads?: boolean
  // Signed-out preview: render the "Go deeper" offers as a teaser that routes
  // here (signup) instead of generating. Takes precedence over showThreads.
  previewHref?: string
}) {
  const tags = article.tags.length ? article.tags : [article.topic]
  // Place the structured visual next to the section it illustrates; -1 → no clear
  // match, so it falls back to rendering after the prose.
  const visualSection = article.visual ? bestSectionForVisual(article.sections, article.visual) : -1
  // Each term → the first section that mentions it (pure; computed once per render).
  const termsBySection = assignTermsToSections(article.sections, article.glossary)
  const calloutsBySection = assignCalloutsToSections(article.sections, article.callouts)

  return (
    <article className="wonder-article">
      <header>
        <div className="wa-tags">
          {tags.map((tag) => (
            <span className="wa-chip" key={tag}>
              {tag}
            </span>
          ))}
        </div>
        <h1 className="wa-title">{article.title}</h1>
        <p className="wa-sub">{article.subtitle}</p>
        <div className="wa-byline">
          <span>{formatDate(article.createdAt)}</span>
          <span className="wa-dot">·</span>
          <span>{article.readingTimeMinutes} min read</span>
          {article.verified ? (
            <>
              <span className="wa-dot">·</span>
              <span
                className="wa-verified"
                title="Every claim independently fact-checked"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M20 6 9 17l-5-5"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Fact-checked
              </span>
            </>
          ) : null}
        </div>
      </header>

      <ArticleCover cover={article.cover} seed={article.topic} />

      <div className="wa-prose">
        {article.sections.map((section, index) => (
          <section className="wa-section" key={index}>
            {section.heading ? <h2 className="wa-h2">{section.heading}</h2> : null}
            <SectionBody
              body={section.body}
              media={article.media}
              terms={termsBySection.get(index) ?? []}
            />
            {/* Structured visual rendered inline, next to the section it illustrates. */}
            {article.visual && index === visualSection ? (
              <ArticleVisualBlock visual={article.visual} />
            ) : null}
            {/* Emphasis callouts (stat / pull-quote) for this section. */}
            {(calloutsBySection.get(index) ?? []).map((c, ci) => (
              <CalloutBlock key={ci} callout={c} />
            ))}
          </section>
        ))}
      </div>

      {/* Fallback only: no section clearly matched the visual → render after prose. */}
      {article.visual && visualSection < 0 ? <ArticleVisualBlock visual={article.visual} /> : null}

      <section className="wa-takeaways">
        <p className="wa-label">{article.takeaways.length} things to remember</p>
        <ol className="wa-list">
          {article.takeaways.map((takeaway, index) => (
            <li key={index}>
              <span className="wa-num">{index + 1}</span>
              <span>{takeaway}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="wa-spark">
        <p className="wa-label">Conversation spark</p>
        <p className="wa-spark-text">{article.conversationSpark}</p>
      </section>

      {previewHref && article.threads?.length ? (
        <Threads threads={article.threads} previewHref={previewHref} />
      ) : showThreads && article.threads?.length ? (
        <Threads threads={article.threads} parentArticleId={article.id} />
      ) : null}
    </article>
  )
}
