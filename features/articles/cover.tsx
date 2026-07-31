import type { ArticleCoverData } from '@/features/articles/types'

/* FNV-1a → mulberry32: deterministic, stable per topic string. */
function seededRandom(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  let a = h >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Dreamy sky palettes (top → bottom). The backstop when there's no photo.
const SKIES = [
  ['#aecbff', '#cdb8ff', '#ffd8be'], // day → dusk
  ['#8fb6ff', '#bcd0ff', '#fff1e6'], // bright morning
  ['#ffd0c0', '#f4b8e7', '#cbb8ff'], // sunset
  ['#bcd3ff', '#e3e0ff', '#fff7f2'], // soft overcast
]

function Puff({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  return (
    <g fill="#ffffff">
      <ellipse cx={cx} cy={cy} rx={s} ry={s * 0.62} />
      <ellipse cx={cx - s * 0.7} cy={cy + s * 0.2} rx={s * 0.6} ry={s * 0.42} />
      <ellipse cx={cx + s * 0.7} cy={cy + s * 0.22} rx={s * 0.66} ry={s * 0.46} />
    </g>
  )
}

export function DeterministicCover({ seed }: { seed: string }) {
  const rand = seededRandom(seed)
  const sky = SKIES[Math.floor(rand() * SKIES.length)]
  const gid = `sky-${seed.replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'x'}`
  const clouds = Array.from({ length: 3 }, () => ({
    cx: 16 + rand() * 128,
    cy: 36 + rand() * 48,
    s: 12 + rand() * 16,
  }))

  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} />
          <stop offset="0.55" stopColor={sky[1]} />
          <stop offset="1" stopColor={sky[2]} />
        </linearGradient>
      </defs>
      <rect width="160" height="100" fill={`url(#${gid})`} />
      {clouds.map((c, i) => (
        <Puff key={i} cx={c.cx} cy={c.cy} s={c.s} />
      ))}
    </svg>
  )
}

export function ArticleCover({
  cover,
  seed,
}: {
  cover?: ArticleCoverData
  seed: string
}) {
  return (
    <div>
      <div className="cover">
        {cover?.imageUrl ? (
          <img src={cover.imageUrl} alt={cover.alt ?? ''} />
        ) : (
          <DeterministicCover seed={seed} />
        )}
      </div>
      {cover?.imageUrl && cover.attribution ? (
        <p className="cover-attr">
          {cover.attribution.href ? (
            <a href={cover.attribution.href} target="_blank" rel="noreferrer">
              {cover.attribution.text}
            </a>
          ) : (
            cover.attribution.text
          )}
        </p>
      ) : null}
    </div>
  )
}
