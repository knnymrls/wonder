import { v } from 'convex/values'
import { action } from './_generated/server'
import { rateLimiter } from './rateLimits'
import { createOpenAIProvider, MODEL_IDS } from '../lib/ai/model'

/**
 * `suggestTopics` — the engine behind the onboarding interest drill-down.
 *
 * The picker starts with 8 themes whose first level of topics is curated (instant,
 * no model call). Tapping a topic to "dig deeper" calls this: it takes the path the
 * user drilled (e.g. ["History", "The Roman Empire"]) and returns ~6 EVEN more
 * specific sub-topics of the last item — so the cloud keeps spawning the deeper you
 * go. Runs on the nano model (gpt-5.4-nano), so it's cents-cheap and fast enough to
 * feel instant; the UI shows a tapped chip pulsing while this resolves.
 *
 * Degrades to [] on any failure (rate limit, parse, model error) — a tap that can't
 * spawn deeper simply selects the topic and stops; onboarding never breaks.
 */

const MAX_PATH = 8 // deepest drill we'll contextualize; beyond this we stop suggesting

export const suggestTopics = action({
  args: {
    // Trail from broad theme to the tapped topic, e.g. ["History", "The Roman Empire"].
    path: v.array(v.string()),
  },
  handler: async (ctx, args): Promise<string[]> => {
    // Rate limit BEFORE the model call. Keyed by the signed-in user (onboarding is
    // in the authed group); the no-identity edge and a global backstop bound abuse.
    const identity = await ctx.auth.getUserIdentity()
    if (identity) {
      const perUser = await rateLimiter.limit(ctx, 'suggestTopicsPerUser', { key: identity.subject })
      if (!perUser.ok) return []
    }
    const global = await rateLimiter.limit(ctx, 'suggestTopicsGlobal')
    if (!global.ok) return []

    // Bound public input: trim, cap each label, cap depth.
    const path = args.path
      .map((s) => s.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, MAX_PATH)
    if (path.length === 0) return []

    const trail = path.join(' → ')
    const focus = path[path.length - 1]

    const system = [
      'You power a curiosity drill-down in a learning app.',
      'Given a path from a broad theme to a specific focus, suggest 6 sub-topics that dig DEEPER into the LAST item — narrower, more specific facets a curious person would want to explore next.',
      'Rules: each label is 2–5 words, concrete and intriguing (a surprising angle beats a generic category), NOT a rephrase or synonym of the focus, no duplicates, no trailing punctuation. Each must work as a one-tap chip.',
      'Return JSON: {"topics": ["...", ...]} with exactly 6 entries.',
    ].join(' ')
    const user = `Path: ${trail}\nSuggest 6 sub-topics that dig deeper into "${focus}".`

    const schema = {
      name: 'subtopics',
      schema: {
        type: 'object',
        properties: {
          topics: { type: 'array', items: { type: 'string' }, minItems: 6, maxItems: 6 },
        },
        required: ['topics'],
        additionalProperties: false,
      },
    }

    let raw: string
    try {
      // nano + no temperature (the nano/judge model rejects a non-default temp).
      const res = await createOpenAIProvider().generate({
        model: MODEL_IDS.judge,
        system,
        user,
        maxOutputTokens: 200,
        jsonSchema: schema,
      })
      raw = res.text
    } catch {
      return []
    }

    let topics: unknown
    try {
      // Strip stray code fences some models add despite response_format.
      const cleaned = raw
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim()
      topics = (JSON.parse(cleaned) as { topics?: unknown }).topics
    } catch {
      return []
    }
    if (!Array.isArray(topics)) return []

    // Clean + de-dupe (case-insensitive), and never echo a label already on the path.
    const seen = new Set(path.map((p) => p.toLowerCase()))
    const out: string[] = []
    for (const t of topics) {
      if (typeof t !== 'string') continue
      const label = t.trim().replace(/[.,;:!?]+$/, '').slice(0, 80)
      if (!label) continue
      const lower = label.toLowerCase()
      if (seen.has(lower)) continue
      seen.add(lower)
      out.push(label)
      if (out.length >= 6) break
    }
    return out
  },
})
