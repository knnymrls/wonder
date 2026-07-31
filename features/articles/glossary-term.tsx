'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { GlossaryEntry } from '@/features/articles/types'

/**
 * An underlined key term with a Wikipedia-style preview. Hover opens it on
 * desktop; tap toggles it on touch (mobile-first) and an outside tap closes it.
 */
export function GlossaryTerm({ entry, children }: { entry: GlossaryEntry; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  // Close on a short delay, not instantly: moving the cursor from the term to the
  // card briefly crosses the gap between them (the card is absolutely positioned),
  // which fires mouseleave. Without this grace period the card vanishes before you
  // can reach it. Re-entering (the card is a child, so it fires mouseenter) cancels
  // the pending close. Paired with the CSS hover bridge over the gap.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }
  const scheduleClose = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => setOpen(false), 160)
  }
  useEffect(() => cancelClose, [])

  // Warm the thumbnail into the browser cache during idle time, so the card's
  // image is already loaded the instant the user hovers (no pop-in delay). Idle
  // so it never competes with the article's own images on first paint.
  useEffect(() => {
    if (!entry.thumbnail) return
    const src = entry.thumbnail
    const preload = () => {
      const img = new Image()
      img.src = src
    }
    const w = window as typeof window & {
      requestIdleCallback?: (cb: () => void) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(preload)
      return () => w.cancelIdleCallback?.(id)
    }
    const t = setTimeout(preload, 1200)
    return () => clearTimeout(t)
  }, [entry.thumbnail])

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('click', onDocClick)
    return () => document.removeEventListener('click', onDocClick)
  }, [open])

  return (
    <span
      ref={ref}
      className="wa-term"
      onMouseEnter={() => {
        cancelClose()
        setOpen(true)
      }}
      onMouseLeave={scheduleClose}
      onClick={(e) => {
        e.stopPropagation()
        setOpen((o) => !o)
      }}
    >
      <span className="wa-term-label">{children}</span>
      {open ? (
        <span className="wa-term-card" role="tooltip" onClick={(e) => e.stopPropagation()}>
          {entry.thumbnail ? (
            <img className="wa-term-thumb" src={entry.thumbnail} alt="" loading="eager" decoding="async" />
          ) : null}
          <span className="wa-term-body">
            <span className="wa-term-title">{entry.title}</span>
            <span className="wa-term-extract">{entry.extract}</span>
            <a
              className="wa-term-link"
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              Read more on Wikipedia →
            </a>
          </span>
        </span>
      ) : null}
    </span>
  )
}
