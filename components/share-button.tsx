'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * Share the current page via the native share sheet, falling back to copying the
 * link. Shows a brief "Link copied" confirmation on the clipboard path.
 */
export function ShareButton({
  title,
  label = 'Share this article',
  className = 'btn btn-ghost btn-sm',
}: {
  title: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  async function share() {
    if (typeof navigator === 'undefined') return
    const url = window.location.href

    if (navigator.share) {
      try {
        await navigator.share({ title, url })
      } catch {
        // user cancelled or share failed — no-op
      }
      return
    }

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), 2000)
      } catch {
        // clipboard blocked (e.g. non-secure context) — nothing else to do
      }
    }
  }

  return (
    <button type="button" className={className} onClick={share}>
      {copied ? 'Link copied ✓' : label}
    </button>
  )
}
