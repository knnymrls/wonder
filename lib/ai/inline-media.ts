// Earned inline media (architecture: research-backed "resolve-or-skip" media).
//
// The writer emits inline tokens — {{img: Canonical Entity Name}} or
// {{img: Entity | caption}} — right after the sentence that introduces a real,
// depictable entity. This module resolves each to a real licensed Wikipedia
// image and REWRITES the body so resolved tokens become {{media:K}} markers
// (indexing the returned media list) and unresolved ones are stripped. Nothing
// is forced: an entity with no free image simply leaves the prose clean.

import type { InlineMedia } from '@/features/articles/types'
import type { ModelProvider } from './model'
import { wikipediaLeadImage } from './images-client'

const USER_AGENT = 'Wonder/1.0 (https://joinfindu.com; wilson@joinfindu.com)'

// At most this many inline images per article — earned, not a gallery.
const MAX_MEDIA = 2

type SearchResp = { query?: { search?: Array<{ title: string }> } }

/** Best-matching Wikipedia article title for a free-text entity, or null. */
async function wikipediaSearchTitle(query: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        query,
      )}&srlimit=1&format=json&origin=*`,
      { headers: { 'User-Agent': USER_AGENT } },
    )
    if (!res.ok) return null
    const data = (await res.json()) as SearchResp
    return data.query?.search?.[0]?.title ?? null
  } catch {
    return null
  }
}

/** Resolve one entity query to a real licensed Wikipedia image, or null. */
async function resolveEntityImage(query: string): Promise<InlineMedia | null> {
  // Try the query as a title first; fall back to a search for the canonical one.
  let photo = await wikipediaLeadImage(query)
  if (!photo) {
    const title = await wikipediaSearchTitle(query)
    if (title) photo = await wikipediaLeadImage(title)
  }
  if (!photo) return null
  return {
    imageUrl: photo.imageUrl,
    alt: photo.alt,
    attribution: photo.attribution,
    width: photo.width,
    height: photo.height,
  }
}

type Section = { heading?: string; body: string }
type ImageAnchor = { entity: string; caption?: string }

const ENTITY_SCHEMA = {
  type: 'object',
  properties: {
    entities: {
      type: 'array',
      maxItems: MAX_MEDIA,
      items: {
        type: 'object',
        properties: { entity: { type: 'string' }, caption: { type: 'string' } },
        required: ['entity'],
        additionalProperties: false,
      },
    },
  },
  required: ['entities'],
  additionalProperties: false,
}

/**
 * DECOUPLED entity pick: a separate, cheap call over the FINISHED article that
 * names 0-2 depictable entities worth a real photo. Kept out of the main article
 * schema on purpose — adding a field there made the writer drop other required
 * fields. Best-effort: any failure yields no images, never blocks the article.
 */
export async function extractImageEntities(
  provider: ModelProvider,
  model: string,
  article: { title: string; sections: Section[] },
): Promise<ImageAnchor[]> {
  const body = article.sections
    .map((s) => (s.heading ? `${s.heading}\n` : '') + s.body)
    .join('\n\n')
  const system = [
    'You pick real, depictable entities from an article that would genuinely benefit from a REAL PHOTO beside the text.',
    'Return 0-2 entities — a specific person, place, building, artwork, organism, or object NAMED in the article. Use the canonical Wikipedia-style name. Optionally add a one-line caption that adds context the article does not already state.',
    'Pick only entities that aid understanding and plausibly have a Wikipedia photo. NEVER abstract concepts, events, processes, or generic categories. If nothing qualifies, return an empty array.',
    'Return ONLY the JSON.',
  ].join('\n')
  try {
    const res = await provider.generate({
      model,
      system,
      user: `Title: ${article.title}\n\n${body}`,
      jsonSchema: { name: 'image_entities', schema: ENTITY_SCHEMA },
    })
    const cleaned = res.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    const parsed = JSON.parse(cleaned) as { entities?: ImageAnchor[] }
    return (parsed.entities ?? []).filter((e) => e?.entity?.trim()).slice(0, MAX_MEDIA)
  } catch {
    return []
  }
}

// The most distinctive word in an entity name, for matching it to a section.
function keyWord(entity: string): string {
  return (
    entity
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .sort((a, b) => b.length - a.length)[0] ?? entity
  ).toLowerCase()
}

/**
 * Resolve the model's `imageAnchors` to real licensed Wikipedia images and place
 * each in the section that discusses it (matched by the entity's key word, so we
 * don't trust a model-supplied index). Resolve-or-skip, capped at MAX_MEDIA: an
 * entity with no free image is simply omitted — nothing is forced. Returns the
 * sections with {{media:K}} markers appended and the ordered media list.
 */
export async function resolveInlineMedia(
  sections: Section[],
  anchors: ImageAnchor[] | undefined,
): Promise<{ sections: Section[]; media: InlineMedia[] }> {
  if (!anchors?.length) return { sections, media: [] }

  // Best-effort: media must never break (or lose) an already-generated article,
  // so any failure here falls back to the original sections with no images.
  try {
    const media: InlineMedia[] = []
    const out: Section[] = sections.map((s) => ({ ...s }))
    const used = new Set<number>() // spread images across sections, don't cluster

    for (const anchor of anchors.slice(0, MAX_MEDIA)) {
      const entity = anchor.entity?.trim()
      if (!entity) continue
      const resolved = await resolveEntityImage(entity)
      if (!resolved) continue

      const k = media.length
      media.push(anchor.caption ? { ...resolved, caption: anchor.caption.trim() } : resolved)

      // Prefer a section that mentions the entity AND doesn't already hold an
      // image; fall back to its first mention, then to any unused section — so two
      // images never bunch in the same section.
      const key = keyWord(entity)
      const mentions = out.flatMap((s, i) => (s.body.toLowerCase().includes(key) ? [i] : []))
      let idx =
        mentions.find((i) => !used.has(i)) ??
        mentions[0] ??
        out.findIndex((_, i) => !used.has(i))
      if (idx < 0) idx = Math.min(out.length - 1, 1)
      used.add(idx)
      out[idx] = { ...out[idx], body: `${out[idx].body.trimEnd()}\n\n{{media:${k}}}` }
    }

    return { sections: out, media }
  } catch {
    return { sections, media: [] }
  }
}
