'use client'

import { useState } from 'react'

/**
 * A labeled, editable set of topic chips, in the app's chip language: each pick is a
 * coral `.topic-chip` (tap to remove — one tap, no ×). Adding uses the same search +
 * plus bar as the onboarding picker — an always-visible field with a coral + button —
 * so it never looks like you're typing inside a tag. Calls onChange with the next
 * list; the parent persists it.
 */
export function EditableChips({
  label,
  topics,
  placeholder = 'Add a topic…',
  onChange,
}: {
  label: string
  topics: string[]
  placeholder?: string
  onChange: (next: string[]) => void
}) {
  const [draft, setDraft] = useState('')

  function commit() {
    const topic = draft.trim()
    if (topic && !topics.some((t) => t.toLowerCase() === topic.toLowerCase())) {
      onChange([...topics, topic])
    }
    setDraft('')
  }

  function remove(topic: string) {
    onChange(topics.filter((t) => t !== topic))
  }

  return (
    <section className="stack" style={{ gap: 12 }}>
      {label ? <p className="section-label">{label}</p> : null}

      {/* The search + plus bar — always on, so the + makes "add" obvious. */}
      <div className="create-own-bar is-inset">
        <SearchIcon />
        <input
          className="create-own-field"
          value={draft}
          placeholder={placeholder}
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
        />
        <button
          type="button"
          className="create-own-add"
          aria-label={label ? `Add to ${label}` : 'Add topic'}
          disabled={!draft.trim()}
          onClick={commit}
        >
          <PlusIcon />
        </button>
      </div>

      {topics.length > 0 && (
        <div className="chip-row">
          {topics.map((topic) => (
            <button
              key={topic}
              type="button"
              className="topic-chip"
              data-selected="true"
              aria-label={`Remove ${topic}`}
              title="Tap to remove"
              onClick={() => remove(topic)}
            >
              {topic}
            </button>
          ))}
        </div>
      )}
    </section>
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
