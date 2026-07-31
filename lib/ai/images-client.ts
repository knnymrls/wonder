// Cover image resolution (architecture doc §8.5).
//
// Returns a resolvable photo candidate or null (caller falls back to the
// deterministic cover). The fetch CHAIN: Wikipedia PageImages (fail-closed
// license check) -> Pexels -> Unsplash. Bytes are downloaded + stored to R2 by
// convex/internal/images.ts; this module only RESOLVES a clean-licensed URL +
// attribution. Defensive: every step returns null on failure, never throws.

import type { ArticleImageIntent } from './article-contract'
import type { ImageCategory } from '@/features/articles/types'

const USER_AGENT = 'Wonder/1.0 (https://joinfindu.com; wilson@joinfindu.com)'

export type ResolvedCover = {
  imageUrl: string
  alt: string
  source: 'wikimedia' | 'pexels' | 'unsplash'
  attribution?: { text: string; href?: string }
  // Intrinsic dimensions (when known) so the renderer can reserve the aspect
  // ratio and avoid layout shift as the image loads.
  width?: number
  height?: number
  // Unsplash REQUIRES firing this on use, and is not rehosted (served via their CDN).
  downloadTriggerUrl?: string
}

async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, ...headers } })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

type ExtMeta = Record<string, { value?: string } | undefined>

// Accept ONLY clearly-reusable licenses; reject anything non-free, restricted, or
// unknown (fail closed). Wikipedia lead images are frequently fair-use.
function licenseIsReusable(meta: ExtMeta | undefined): {
  ok: boolean
  attribution?: { text: string }
} {
  const license = String(meta?.License?.value ?? '').toLowerCase()
  const nonFree = String(meta?.NonFree?.value ?? '') === '1'
  const restrictions = String(meta?.Restrictions?.value ?? '')
  // Commons returns "" or "0" when there are no restrictions; any other value
  // (e.g. "trademarked", "personality rights") means reject.
  if (nonFree || (restrictions !== '' && restrictions !== '0')) return { ok: false }
  const reusable = license === 'pd' || license === 'cc0' || /^cc-by(-sa)?/.test(license)
  if (!reusable) return { ok: false }
  const artist = String(meta?.Artist?.value ?? '').replace(/<[^>]*>/g, '').trim()
  const shortName = String(meta?.LicenseShortName?.value ?? license.toUpperCase())
  return { ok: true, attribution: { text: artist ? `${artist} / ${shortName}` : shortName } }
}

type ImgDims = { source?: string; width?: number; height?: number }
type PageImagesResp = {
  query?: {
    pages?: Record<string, { pageimage?: string; thumbnail?: ImgDims; original?: ImgDims }>
  }
}
type ImageInfoResp = {
  query?: { pages?: Record<string, { missing?: string; imageinfo?: Array<{ extmetadata?: ExtMeta }> }> }
}

export async function wikipediaLeadImage(title: string): Promise<ResolvedCover | null> {
  // 1. Lead image filename + original url (pilicense=free already excludes most non-free).
  const pi = await getJson<PageImagesResp>(
    `https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail|original|name&pithumbsize=1280&pilicense=free&titles=${encodeURIComponent(title)}&format=json&origin=*`,
  )
  const page = Object.values(pi?.query?.pages ?? {})[0]
  const fileName = page?.pageimage
  // Prefer a sensibly-sized thumbnail (≤1280px) over the full original, which can
  // be tens of thousands of pixels wide and slow to load inline.
  const chosen = page?.thumbnail?.source ? page.thumbnail : page?.original
  const original = chosen?.source
  if (!fileName || !original) return null
  // Skip vector icons/logos/diagrams (SVG) — they make poor photo covers (e.g. a
  // Greek-psi icon for "cognitive dissonance"). Fall through to Pexels photography.
  if (/\.svg$/i.test(fileName) || /\.svg$/i.test(original)) return null

  // 2. Verify license on Commons (fail closed if the file isn't on Commons -> local fair-use).
  const ii = await getJson<ImageInfoResp>(
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:' + fileName)}&prop=imageinfo&iiprop=url|extmetadata&format=json&origin=*`,
  )
  const cpage = Object.values(ii?.query?.pages ?? {})[0]
  if (!cpage || cpage.missing !== undefined) return null
  const verdict = licenseIsReusable(cpage.imageinfo?.[0]?.extmetadata)
  if (!verdict.ok) return null

  return {
    imageUrl: original,
    alt: title,
    source: 'wikimedia',
    width: chosen?.width,
    height: chosen?.height,
    attribution: verdict.attribution
      ? { ...verdict.attribution, href: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName)}` }
      : undefined,
  }
}

type PexelsResp = {
  photos?: Array<{
    src?: { large?: string }
    alt?: string
    photographer?: string
    photographer_url?: string
  }>
}

export async function pexelsPhoto(query: string): Promise<ResolvedCover | null> {
  const key = process.env.PEXELS_API_KEY
  if (!key) return null
  const data = await getJson<PexelsResp>(
    `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=1`,
    { Authorization: key },
  )
  const photo = data?.photos?.[0]
  if (!photo?.src?.large) return null
  return {
    imageUrl: photo.src.large,
    alt: photo.alt || query,
    source: 'pexels',
    attribution: { text: `${photo.photographer ?? 'Photographer'} / Pexels`, href: photo.photographer_url },
  }
}

type UnsplashResp = {
  results?: Array<{
    urls?: { regular?: string }
    alt_description?: string
    user?: { name?: string; links?: { html?: string } }
    links?: { download_location?: string }
  }>
}

export async function unsplashPhoto(query: string): Promise<ResolvedCover | null> {
  const key = process.env.UNSPLASH_ACCESS_KEY
  if (!key) return null
  const data = await getJson<UnsplashResp>(
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&per_page=1`,
    { Authorization: `Client-ID ${key}` },
  )
  const photo = data?.results?.[0]
  if (!photo?.urls?.regular) return null
  return {
    imageUrl: photo.urls.regular,
    alt: photo.alt_description || query,
    source: 'unsplash',
    attribution: {
      text: `${photo.user?.name ?? 'Photographer'} / Unsplash`,
      href: `${photo.user?.links?.html ?? 'https://unsplash.com'}?utm_source=Wonder&utm_medium=referral`,
    },
    downloadTriggerUrl: photo.links?.download_location,
  }
}

// Per-category evocative fallback query — used when no specific photo resolves
// (abstract topics, or a weak imageQuery). A themed editorial stock image still
// beats a flat backdrop, so nearly every cover ends up a real photo. Tuned to read
// as a magazine cover, not clip-art.
const CATEGORY_STOCK_QUERY: Record<ImageCategory, string> = {
  history: 'vintage archive photograph',
  science: 'scientific laboratory macro',
  culture: 'art gallery vibrant',
  ai: 'abstract technology network',
  psychology: 'contemplative human silhouette',
  design: 'minimal geometric architecture',
}

// Resolve a cover photo for ANY topic. Order: a licensed Wikipedia lead image for a
// specific named subject → a stock photo for the model's imageQuery → a
// category-themed stock photo. Returns null only if every photo source misses (then
// buildCover falls back to the deterministic cover). `depictable=false` no longer
// short-circuits to the backdrop — abstract topics still get an evocative photo;
// the flag only gates the Wikipedia entity lookup (which needs a real subject).
export async function resolveCover(intent: ArticleImageIntent): Promise<ResolvedCover | null> {
  if (intent.depictable && intent.wikipediaTitle) {
    const wiki = await wikipediaLeadImage(intent.wikipediaTitle)
    if (wiki) return wiki
  }
  const byQuery = (await pexelsPhoto(intent.imageQuery)) ?? (await unsplashPhoto(intent.imageQuery))
  if (byQuery) return byQuery
  const themed = CATEGORY_STOCK_QUERY[intent.imageCategory]
  return (await pexelsPhoto(themed)) ?? (await unsplashPhoto(themed))
}
