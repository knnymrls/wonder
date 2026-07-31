'use client'

import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import type { Id } from '@/convex/_generated/dataModel'
import type { FeedbackReaction, FeedbackReason } from '@/features/articles/types'
import { track } from '@/lib/analytics'

export function Segmented({
  options,
  defaultValue,
  onChange,
}: {
  options: string[]
  defaultValue?: string
  onChange?: (value: string) => void
}) {
  const [value, setValue] = useState(defaultValue ?? options[0])
  // Re-sync when the source value changes externally (e.g. another tab),
  // while keeping clicks instant — React's adjust-state-during-render pattern.
  const [prevDefault, setPrevDefault] = useState(defaultValue)
  if (defaultValue !== prevDefault) {
    setPrevDefault(defaultValue)
    setValue(defaultValue ?? options[0])
  }
  return (
    <div className="segmented" role="group">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          data-active={value === option}
          onClick={() => {
            setValue(option)
            onChange?.(option)
          }}
        >
          {option}
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  defaultOn = false,
  onChange,
}: {
  defaultOn?: boolean
  onChange?: (on: boolean) => void
}) {
  const [on, setOn] = useState(defaultOn)
  // Re-sync on external change while keeping clicks instant.
  const [prevDefault, setPrevDefault] = useState(defaultOn)
  if (defaultOn !== prevDefault) {
    setPrevDefault(defaultOn)
    setOn(defaultOn)
  }
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-checked={on}
      data-on={on}
      onClick={() => {
        const next = !on
        setOn(next)
        onChange?.(next)
      }}
    >
      <span />
    </button>
  )
}

const REACTIONS: { value: FeedbackReaction; label: string }[] = [
  { value: 'loved', label: 'Loved it' },
  { value: 'meh', label: 'Meh' },
  { value: 'not_for_me', label: 'Not for me' },
]

// Only shown after a lukewarm/negative reaction — the actionable diagnostic.
const REASONS: { value: FeedbackReason; label: string }[] = [
  { value: 'too_basic', label: 'Too basic' },
  { value: 'too_dense', label: 'Too dense' },
  { value: 'wrong_topic', label: 'Wrong topic' },
  { value: 'boring_angle', label: 'Boring angle' },
]

/**
 * Two-step article feedback. The reaction is the primary signal; a 'meh' /
 * 'not for me' reveals a reason chip (each maps to a generation lever). Tuning
 * flows into the next daily article via dailyContext → topic/depth adjustment.
 */
export function FeedbackControls({ articleId }: { articleId: Id<'articles'> }) {
  const current = useQuery(api.feedback.getForArticle, { articleId })
  const submit = useMutation(api.feedback.submit)
  const reaction = current?.reaction
  const showReasons = reaction === 'meh' || reaction === 'not_for_me'

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="chip-row">
        {REACTIONS.map((r) => (
          <button
            key={r.value}
            type="button"
            className="chip"
            data-selected={reaction === r.value}
            onClick={() => {
              track('feedback_submitted', { articleId, reaction: r.value })
              submit({ articleId, reaction: r.value })
            }}
          >
            {r.label}
          </button>
        ))}
      </div>
      {showReasons ? (
        <div className="chip-row">
          {REASONS.map((r) => (
            <button
              key={r.value}
              type="button"
              className="chip"
              data-selected={current?.reason === r.value}
              onClick={() => {
                if (!reaction) return
                track('feedback_submitted', { articleId, reaction, reason: r.value })
                submit({ articleId, reaction, reason: r.value })
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
