'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useAction } from 'convex/react'
import { api } from '@/convex/_generated/api'
import type { OnboardingStepProps } from '../types'

/**
 * Step 1 — "What are you curious about?"
 *
 * Everything here is just a "thing" — there are no themes vs topics, no open/closed
 * state. The screen starts with an always-on search bar and a row of ~8 broad things
 * (Space, History, …), each marked with an emoji so you know they're the wide entry
 * points. Tap ANY thing and two things happen, identically at every level: it's added
 * to your picks (coral) AND it spawns more specific things right after it, inline. Keep
 * tapping to dig; the cloud only ever grows — nothing collapses.
 *
 *  - The broad things' first level is curated (instant, no model call). Going deeper
 *    calls `api.interests.suggestTopics` on the nano model — cents-cheap and fast, so
 *    a tap feels instant; the tapped chip pulses while its children resolve.
 *  - One chip look everywhere (`.topic-chip`): white = available, light coral =
 *    picked. The only extra on the broad things is a leading emoji.
 *  - The search bar is the specific-first path: type it, hit + (or Enter). Custom
 *    picks — and anything the preview seam carried in — surface as coral chips right
 *    under it, and count toward the minimum.
 *  - Soft gate: pick at least MIN; the CTA counts down instead of erroring.
 *  - We always pass the FULL current selection to `ctx.next`; `applyOnboarding`
 *    merges it case-insensitively and never clobbers a seeded value.
 */

const MIN = 3
const MAX_DEPTH = 6 // stop spawning deeper past this; a tap there just (de)selects

const CATEGORIES: { name: string; emoji: string; topics: string[] }[] = [
  {
    name: 'Space',
    emoji: '🪐',
    topics: ['Black holes', 'How the universe began', 'Could there be aliens', "What's inside a star", 'The Moon landing', 'The edge of the universe'],
  },
  {
    name: 'History',
    emoji: '🏛️',
    topics: ['The Roman Empire', 'Colonialism', 'Ancient Egypt', 'Vikings', 'World War II', 'The Silk Road'],
  },
  {
    name: 'Mind & body',
    emoji: '🧠',
    topics: ['Why we dream', 'What happens when we die', 'How memory works', 'Why music gives us chills', 'The science of love', 'Why we get bored'],
  },
  {
    name: 'Money & power',
    emoji: '💰',
    topics: ['Who invented money', 'How billionaires get rich', 'Why some countries are poor', 'Inflation explained', 'The history of taxes', 'Who really runs the world'],
  },
  {
    name: 'Tech',
    emoji: '💻',
    topics: ['How AI actually works', 'Will robots take our jobs', 'How phones know everything', 'Self-driving cars', "The internet's hidden plumbing", 'Cyber attacks'],
  },
  {
    name: 'Nature',
    emoji: '🌿',
    topics: ['Why the dinosaurs died', 'The deep ocean', 'Volcanoes', 'Animal intelligence', 'How weather works', 'The Northern Lights'],
  },
  {
    name: 'Culture',
    emoji: '🎭',
    topics: ['The World Cup', 'Why time speeds up', 'How language evolved', 'The story behind coffee', 'How movies fool us', 'Why we crave sugar'],
  },
  {
    name: 'Mysteries',
    emoji: '🔮',
    topics: ['The Bermuda Triangle', 'Why we believe conspiracies', 'Unsolved disappearances', 'Déjà vu', 'The placebo effect', 'Near-death experiences'],
  },
]

// Lower-cased set of every curated label — tells curated picks apart from custom
// / preview-seeded topics (which surface under the search bar).
const CURATED = new Set(CATEGORIES.flatMap((c) => c.topics).map((t) => t.toLowerCase()))
// The broad entry things, in order, + their leading emoji.
const ROOT_IDS = CATEGORIES.map((c) => catId(c.name))
const TOP_EMOJI = new Map(CATEGORIES.map((c) => [c.name, c.emoji]))

// One chip in the tree. depth 0 = a broad entry thing, >=1 = something spawned by a
// tap. `childIds` is null until tapped; tapping fills it (curated at depth 0, model
// deeper) and it is NEVER cleared — the cloud only grows.
type Node = {
  id: string
  label: string
  depth: number
  parentId: string | null
  childIds: string[] | null
  loading: boolean
}

function catId(name: string) {
  return `c:${name}`
}
function childId(parentId: string, label: string) {
  return `${parentId}›${label}`
}

function initialNodes(): Record<string, Node> {
  const nodes: Record<string, Node> = {}
  for (const cat of CATEGORIES) {
    const id = catId(cat.name)
    nodes[id] = { id, label: cat.name, depth: 0, parentId: null, childIds: null, loading: false }
  }
  return nodes
}

// Attach spawned children to a node (de-duped, case-insensitive). Sets `childIds`
// (possibly empty) so the thing reads as expanded; existing children are kept.
function withChildren(
  prev: Record<string, Node>,
  parentId: string,
  labels: string[],
  parentDepth: number,
): Record<string, Node> {
  const parent = prev[parentId]
  if (!parent) return prev
  const next = { ...prev }
  const childIds: string[] = []
  const seen = new Set<string>()
  for (const label of labels) {
    const lower = label.toLowerCase()
    if (seen.has(lower)) continue
    seen.add(lower)
    const id = childId(parentId, label)
    if (next[id]) continue
    childIds.push(id)
    next[id] = { id, label, depth: parentDepth + 1, parentId, childIds: null, loading: false }
  }
  next[parentId] = { ...parent, childIds, loading: false }
  return next
}

export function InterestsStep({ ctx }: OnboardingStepProps) {
  const suggest = useAction(api.interests.suggestTopics)

  const [nodes, setNodes] = useState<Record<string, Node>>(initialNodes)
  const [selected, setSelected] = useState<Set<string>>(() => new Set(ctx.draft.interests ?? []))
  // Custom adds + preview-seeded interests (anything not a curated label). These get
  // their own chip row under the search bar; spawned things do NOT.
  const [customLabels, setCustomLabels] = useState<Set<string>>(
    () => new Set([...(ctx.draft.interests ?? [])].filter((t) => !CURATED.has(t.toLowerCase()))),
  )
  const [draft, setDraft] = useState('')

  // Case-insensitive membership lookup for "is this chip picked?".
  const selectedLower = useMemo(() => new Set([...selected].map((t) => t.toLowerCase())), [selected])
  const isOn = (label: string) => selectedLower.has(label.toLowerCase())

  function toggleSelected(label: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      const existing = [...next].find((t) => t.toLowerCase() === label.toLowerCase())
      if (existing) next.delete(existing)
      else next.add(label)
      return next
    })
  }

  // Labels from the broad root down to (and including) this node — the path we send
  // the model so it knows what "deeper" means in context.
  function pathLabels(nodeId: string): string[] {
    const labels: string[] = []
    let cur: Node | undefined = nodes[nodeId]
    while (cur) {
      labels.push(cur.label)
      cur = cur.parentId ? nodes[cur.parentId] : undefined
    }
    return labels.reverse()
  }

  // The ONE interaction, identical for every thing at every level: tap (de)selects it
  // and — on first tap — spawns more specific things right after it. Never collapses.
  async function onChipClick(node: Node) {
    toggleSelected(node.label)
    if (node.childIds !== null || node.loading || node.depth >= MAX_DEPTH) return

    // The broad entry things spawn their curated children — instant, no model call.
    if (node.depth === 0) {
      const topics = CATEGORIES.find((c) => c.name === node.label)?.topics ?? []
      setNodes((prev) => withChildren(prev, node.id, topics, node.depth))
      return
    }

    // Everything deeper spawns from the nano model.
    setNodes((prev) => (prev[node.id] ? { ...prev, [node.id]: { ...prev[node.id], loading: true } } : prev))
    let subs: string[] = []
    try {
      subs = await suggest({ path: pathLabels(node.id) })
    } catch {
      subs = []
    }
    setNodes((prev) => withChildren(prev, node.id, subs, node.depth))
  }

  // Render a thing and its spawned children inline (DFS) so each child sits directly
  // after its parent in the single wrapping row — the cloud that keeps growing.
  function renderSubtree(nodeId: string): ReactNode[] {
    const node = nodes[nodeId]
    if (!node) return []
    const on = isOn(node.label)
    const emoji = node.depth === 0 ? TOP_EMOJI.get(node.label) : undefined
    const els: ReactNode[] = [
      <button
        key={node.id}
        type="button"
        className="topic-chip"
        data-selected={on ? 'true' : undefined}
        data-loading={node.loading ? 'true' : undefined}
        aria-pressed={on}
        aria-busy={node.loading}
        onClick={() => onChipClick(node)}
      >
        {emoji && (
          <span className="chip-emoji" aria-hidden="true">
            {emoji}
          </span>
        )}
        {node.label}
        {node.loading && <span className="chip-spinner" aria-hidden="true" />}
      </button>,
    ]
    if (node.childIds) for (const cid of node.childIds) els.push(...renderSubtree(cid))
    return els
  }

  function commitCustom() {
    const topic = draft.trim()
    if (topic) {
      setSelected((prev) =>
        [...prev].some((t) => t.toLowerCase() === topic.toLowerCase()) ? prev : new Set(prev).add(topic),
      )
      setCustomLabels((prev) =>
        [...prev].some((t) => t.toLowerCase() === topic.toLowerCase()) ? prev : new Set(prev).add(topic),
      )
    }
    setDraft('')
  }

  function removeCustom(label: string) {
    const drop = (set: Set<string>) => {
      const next = new Set(set)
      for (const t of [...next]) if (t.toLowerCase() === label.toLowerCase()) next.delete(t)
      return next
    }
    setSelected(drop)
    setCustomLabels(drop)
  }

  // Newest first so a freshly added tag lands at the very top of the cloud.
  const customs = [...customLabels].reverse()

  const count = selected.size
  const ready = count >= MIN
  const ctaLabel = ready
    ? ctx.isLast
      ? 'Finish →'
      : 'Continue →'
    : count === 0
      ? `Pick ${MIN} to start`
      : `Pick ${MIN - count} more`

  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="stack" style={{ gap: 8 }}>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-plum sm:text-[32px]">
          What are you curious about?
        </h1>
        <p className="text-[1.02rem] leading-snug text-ink/60">
          Search for anything specific, or tap below to explore — every tap digs deeper. We&rsquo;ll
          turn your picks into one wonder a day.
        </p>
      </div>

      {/* Search bar + ONE tag cloud: your own tags sit at the top (newest first),
          then the broad things and everything they spawn — all one container. */}
      <div className="stack" style={{ gap: 14 }}>
        <div className="create-own-bar">
          <SearchIcon />
          <input
            className="create-own-field"
            value={draft}
            placeholder="Curious about something specific?"
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitCustom()
              }
            }}
          />
          <button
            type="button"
            className="create-own-add"
            aria-label="Add topic"
            disabled={!draft.trim()}
            onClick={commitCustom}
          >
            <PlusIcon />
          </button>
        </div>

        <div className="chip-row">
          {customs.map((topic) => (
            <button
              key={`custom:${topic}`}
              type="button"
              className="topic-chip"
              data-selected="true"
              aria-pressed={true}
              aria-label={`Remove ${topic}`}
              title="Tap to remove"
              onClick={() => removeCustom(topic)}
            >
              {topic}
            </button>
          ))}
          {ROOT_IDS.flatMap((id) => renderSubtree(id))}
        </div>
      </div>

      {/* Sticky so the CTA is always reachable; cream backdrop so chips scroll
          cleanly under it. Soft gate — disabled until MIN, never errors. */}
      <div className="sticky bottom-0 z-10 bg-cream pb-3 pt-4">
        <button
          type="button"
          className="pw-cta min-h-[52px] w-full rounded-full disabled:opacity-50"
          disabled={!ready}
          onClick={() => ctx.next({ interests: Array.from(selected) })}
        >
          {ctaLabel}
        </button>
      </div>
    </div>
  )
}

function PlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg className="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
