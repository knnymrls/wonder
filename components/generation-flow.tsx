'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useAction, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import { WonderCloud, WonderMark } from '@/components/landing-icons'
import { ArticleReader } from '@/features/articles/article-reader'
import { toGeneratedArticle } from '@/features/articles/from-doc'
import { PreviewCtaPill } from '@/components/preview-cta-pill'
import { buildDraftArticle } from '@/components/generation-draft-article'
import { track } from '@/lib/analytics'
import { getAnonymousId } from '@/lib/anonymous-id'

const PHASES = [
  'Reading your curiosity',
  'Finding a surprising angle',
  'Pulling the threads together',
  'Writing your wonder',
]

// Clouds rise from evenly-spaced lanes across the bottom so they come out
// uniformly (each cloud is centered on its lane via translateX in gf-spawn).
function puffStyle(pid: number): CSSProperties {
  const lanes = 7
  const lane = (pid * 3) % lanes // hops through every lane → even coverage
  const left = ((lane + 0.5) / lanes) * 100
  const size = 120 + ((pid * 53) % 110)
  const dur = 5200 + ((pid * 37) % 1800)
  return { left: `${left}%`, width: `${size}px`, animationDuration: `${dur}ms` }
}

export function GenerationFlow({ prompt, demo = false }: { prompt: string; demo?: boolean }) {
  const generate = useAction(api.generation.generatePreview)
  const [phase, setPhase] = useState(0)
  const [articleId, setArticleId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [puffs, setPuffs] = useState<number[]>([])
  const [demoReady, setDemoReady] = useState(false)
  const started = useRef(false)
  const nextPuff = useRef(0)

  // A topic-shaped draft the title forms from while the real wonder generates.
  const draft = buildDraftArticle(prompt)
  const titleWords = draft.title.split(' ')

  // Once generation returns an id, fetch the real article and reveal it inline.
  const fetched = useQuery(api.articles.getPreview, articleId ? { articleId } : 'skip')
  const realArticle = fetched ? toGeneratedArticle(fetched) : null
  // Demo mode (?demo=1) reveals the draft so the full flow is viewable without
  // the generation backend (e.g. while the OpenAI key is unfunded).
  const article = demo ? (demoReady ? draft : null) : realArticle
  const revealed = Boolean(article)

  // Clouds start sparse and get denser the longer it loads — so the sky
  // visibly fills up as progress accrues. Recursive timeout ramps the rate.
  useEffect(() => {
    if (revealed) return
    const start = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      setPuffs((p) => [...p.slice(-18), nextPuff.current++])
      const t = Math.min((Date.now() - start) / 11000, 1) // 0 → 1 over 11s
      timer = setTimeout(tick, 1500 - t * 1150) // sparse 1500ms → full 350ms
    }
    timer = setTimeout(tick, 800)
    return () => clearTimeout(timer)
  }, [revealed])

  // Advance the forming phases, holding on the last while generation runs.
  useEffect(() => {
    const timer = setInterval(() => {
      setPhase((c) => Math.min(c + 1, PHASES.length - 1))
    }, 2200)
    return () => clearInterval(timer)
  }, [])

  // Demo mode: run the forming for a beat, then reveal the draft article.
  useEffect(() => {
    if (!demo) return
    const t = setTimeout(() => setDemoReady(true), 7000)
    return () => clearTimeout(t)
  }, [demo])

  // Kick off the real generation exactly once.
  useEffect(() => {
    if (demo || started.current) return
    started.current = true

    let settled = false
    const timeout = setTimeout(() => {
      if (settled) return
      settled = true
      track('preview_generation_failed', { reason: 'timeout' })
      setError('This one’s taking longer than usual to write. Give it another try?')
    }, 90_000)

    // The stable device id keys both the free-taste rate limit and the preview
    // session the Seam claims at account creation. '' (storage unavailable) is
    // omitted so the action treats it as no stable id.
    const anonymousId = getAnonymousId()
    generate({ originalPrompt: prompt, ...(anonymousId ? { anonymousId } : {}) })
      .then(({ articleId }) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        track('preview_generated')
        setArticleId(String(articleId))
      })
      .catch((err: unknown) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        track('preview_generation_failed', {
          reason: err instanceof Error ? err.message : 'unknown',
        })
        setError(err instanceof Error ? err.message : 'Generation failed')
      })
  }, [prompt, generate, demo])

  if (error) {
    return (
      <div className="gf-root gf-center">
        <style>{CSS}</style>
        <div className="gf-err">
          <p className="gf-err-title">We couldn&rsquo;t build that one.</p>
          <p className="gf-err-meta">{error}</p>
          <Link className="gf-err-link" href="/#start">
            ‹ Try a different topic
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="gf-root" data-revealed={revealed}>
      <style>{CSS}</style>

      {/* Forming layer — fades as the article slides up over it. */}
      <div className="gf-forming">
        <div className="gf-sky" />
        <div className="gf-light" />

        <div className="gf-clouds">
          <div className="gf-cw gf-cw1"><WonderCloud className="gf-cloud gf-cloud-a" /></div>
          <div className="gf-cw gf-cw2"><WonderCloud className="gf-cloud gf-cloud-b" /></div>
          <div className="gf-cw gf-cw3"><WonderCloud className="gf-cloud gf-cloud-c" /></div>
          <div className="gf-cw gf-cw4"><WonderCloud className="gf-cloud gf-cloud-d" /></div>
        </div>

        {/* Continuously spawning clouds = "it's loading". */}
        <div className="gf-spawn" aria-hidden="true">
          {puffs.map((pid) => (
            <span
              key={pid}
              className="gf-puff"
              style={puffStyle(pid)}
              onAnimationEnd={() => setPuffs((p) => p.filter((x) => x !== pid))}
            >
              <WonderCloud className="gf-puff-svg" />
            </span>
          ))}
        </div>

        <div className="gf-stage">
          <div className="gf-sprite-wrap">
            <span className="gf-sprite-glow" />
            <WonderMark className="gf-sprite" aria-hidden={true} />
          </div>

          <p className="gf-status" role="status" aria-live="polite">
            {PHASES[phase]}
          </p>

          <div className="gf-title-slot">
            {phase >= 1 ? (
              <h2 className="gf-title">
                {titleWords.map((w, i) => (
                  <span className="gf-word" key={`${i}-${w}`} style={{ animationDelay: `${i * 65}ms` }}>
                    {w}
                  </span>
                ))}
              </h2>
            ) : null}
          </div>

          <div className="gf-sub-slot">
            {phase >= 2 ? <p className="gf-sub gf-pop">{draft.subtitle}</p> : null}
          </div>

        </div>
      </div>

      {/* Reveal — the real article slides up and becomes the page. */}
      {revealed && article ? (
        <div className="gf-reveal">
          <div className="gf-article">
            <ArticleReader article={article} previewHref="/sign-up" />
          </div>
        </div>
      ) : null}

      {/* Outside .gf-reveal — its transform would otherwise break position:fixed. */}
      {revealed && article ? <PreviewCtaPill /> : null}
    </div>
  )
}

const CSS = `
.gf-root {
  position: fixed;
  inset: 0;
  z-index: 100;
  overflow: hidden;
  font-family: var(--font-sans);
  background: linear-gradient(180deg, #8fb6ff 0%, #a6c3ff 36%, #c0d3ff 70%, #dbe7ff 100%);
}
.gf-center { display: grid; place-items: center; padding: 32px; }
.gf-forming { position: absolute; inset: 0; transition: opacity 450ms ease; }
.gf-root[data-revealed='true'] .gf-forming { opacity: 0; }
.gf-sky {
  position: absolute;
  left: -10%;
  right: -10%;
  top: -55%;
  height: 175%;
  background: linear-gradient(180deg, #84aeff 0%, #9cbcff 35%, #bcd0ff 65%, #dbe7ff 100%);
  animation: gf-rise 18s cubic-bezier(0.33, 0, 0.2, 1) forwards;
  will-change: transform;
}
@keyframes gf-rise {
  from { transform: translateY(0); }
  to { transform: translateY(-16%); }
}
.gf-light {
  position: absolute;
  left: 50%;
  top: 42%;
  width: 440px;
  height: 440px;
  transform: translate(-50%, -50%);
  background: radial-gradient(circle, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 64%);
  filter: blur(16px);
  pointer-events: none;
  animation: gf-glow 7s ease-in-out infinite;
}
@keyframes gf-glow {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 0.95; }
}
.gf-clouds { position: absolute; inset: -14%; pointer-events: none; }
.gf-cw { position: absolute; animation: gf-cloud-rise 1200ms cubic-bezier(0.22, 1, 0.36, 1) both; }
.gf-cw1 { top: -8%; left: -20%; }
.gf-cw2 { top: -6%; right: -22%; animation-delay: 160ms; }
.gf-cw3 { bottom: 5%; left: -16%; animation-delay: 320ms; }
.gf-cw4 { bottom: 7%; right: -18%; animation-delay: 480ms; }
@keyframes gf-cloud-rise {
  0% { opacity: 0; transform: translateY(130px); }
  100% { opacity: 1; transform: translateY(0); }
}
.gf-cloud { display: block; color: #ffffff; }
.gf-cloud-a { width: 320px; opacity: 0.85; filter: blur(1px); animation: gf-float-a 16s ease-in-out infinite; }
.gf-cloud-b { width: 320px; opacity: 0.85; filter: blur(1px); animation: gf-float-b 19s ease-in-out infinite; }
.gf-cloud-c { width: 230px; opacity: 0.6; filter: blur(2px); animation: gf-float-b 22s ease-in-out infinite; }
.gf-cloud-d { width: 230px; opacity: 0.6; filter: blur(2px); animation: gf-float-a 25s ease-in-out infinite; }
@keyframes gf-float-a {
  0%   { transform: translate(0, 0) rotate(0deg); }
  25%  { transform: translate(14px, -10px) rotate(2.5deg); }
  50%  { transform: translate(5px, 9px) rotate(-1.5deg); }
  75%  { transform: translate(-11px, -4px) rotate(1.5deg); }
  100% { transform: translate(0, 0) rotate(0deg); }
}
@keyframes gf-float-b {
  0%   { transform: translate(0, 0) rotate(0deg); }
  25%  { transform: translate(-12px, 8px) rotate(-2.5deg); }
  50%  { transform: translate(-4px, -11px) rotate(2deg); }
  75%  { transform: translate(11px, 6px) rotate(-1deg); }
  100% { transform: translate(0, 0) rotate(0deg); }
}
.gf-spawn { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.gf-puff {
  position: absolute;
  bottom: -6%;
  opacity: 0;
  animation-name: gf-spawn;
  animation-timing-function: ease-out;
  animation-fill-mode: forwards;
}
.gf-puff-svg { display: block; width: 100%; height: auto; color: #ffffff; filter: blur(2px); }
@keyframes gf-spawn {
  0% { opacity: 0; transform: translate(-50%, 10px) scale(0.45); }
  12% { opacity: 0.48; }
  100% { opacity: 0.48; transform: translate(-50%, -125vh) scale(1.25); }
}
.gf-stage {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 56px 32px;
  text-align: center;
}
.gf-sprite-wrap {
  position: relative;
  display: grid;
  place-items: center;
  width: 76px;
  height: 64px;
  animation: gf-bob 3.6s ease-in-out infinite;
}
.gf-sprite { position: relative; width: 58px; height: auto; color: #ffffff; }
.gf-sprite-glow {
  position: absolute;
  width: 140px;
  height: 140px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.7) 0%, rgba(255, 255, 255, 0) 65%);
  animation: gf-glow 4.5s ease-in-out infinite;
}
@keyframes gf-bob {
  0%, 100% { transform: translateY(0) rotate(-1.5deg); }
  50% { transform: translateY(-7px) rotate(1.5deg); }
}
.gf-status {
  margin: 0;
  font-size: 13.5px;
  font-weight: 500;
  color: rgba(45, 45, 45, 0.5);
  animation: gf-fade 600ms ease both;
}
@keyframes gf-fade { 0% { opacity: 0; } 100% { opacity: 1; } }
.gf-title-slot { min-height: 80px; display: flex; align-items: center; justify-content: center; }
.gf-sub-slot { min-height: 52px; display: flex; align-items: center; justify-content: center; }
.gf-pop { opacity: 0; animation: gf-pop 760ms cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes gf-pop {
  0% { opacity: 0; transform: translateY(40px); filter: blur(6px); }
  60% { opacity: 1; }
  100% { opacity: 1; transform: translateY(0); filter: blur(0); }
}
.gf-title {
  margin: 0;
  max-width: 460px;
  font-size: 29px;
  line-height: 1.16;
  font-weight: 700;
  color: #2b2b2b;
}
.gf-word {
  display: inline-block;
  margin-right: 0.26em;
  opacity: 0;
  animation: gf-word-up 700ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes gf-word-up {
  0% { opacity: 0; transform: translateY(38px); filter: blur(7px); }
  100% { opacity: 1; transform: translateY(0); filter: blur(0); }
}
.gf-sub {
  margin: 0;
  max-width: 380px;
  font-size: 15px;
  line-height: 1.45;
  color: rgba(45, 45, 45, 0.62);
}
.gf-reveal {
  position: absolute;
  inset: 0;
  z-index: 5;
  background: var(--color-cream, #fff7f2);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  transform: translateY(100%);
  animation: gf-sheet-up 900ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
@keyframes gf-sheet-up {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
.gf-article {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 36px 20px 120px;
  animation: gf-article-in 600ms ease 220ms both;
}
@keyframes gf-article-in {
  0% { opacity: 0; transform: translateY(16px); }
  100% { opacity: 1; transform: translateY(0); }
}
.gf-err { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; }
.gf-err-title { margin: 0; font-size: 17px; font-weight: 600; color: #2b2b2b; }
.gf-err-meta { margin: 0; font-size: 14px; color: rgba(45, 45, 45, 0.6); max-width: 300px; }
.gf-err-link { margin-top: 6px; font-size: 14px; font-weight: 600; color: #5f9bff; text-decoration: none; }
@media (prefers-reduced-motion: reduce) {
  .gf-sky, .gf-cloud, .gf-light, .gf-sprite-wrap, .gf-sprite-glow, .gf-puff { animation: none !important; }
  .gf-cw, .gf-pop, .gf-word, .gf-status, .gf-reveal, .gf-article { animation-duration: 280ms !important; }
}
`
