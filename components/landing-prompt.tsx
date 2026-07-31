'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { IconArrowUp } from '@/components/landing-icons'
import { FOCUS_PROMPT_EVENT } from '@/lib/focus-prompt'
import { track } from '@/lib/analytics'

// Each chip shows a short topic but drops a full question into the box, so the
// user can tweak it before sending.
const suggestions = [
  { label: 'The World Cup', query: "What's the story behind the World Cup?" },
  { label: 'Who invented money', query: 'Who invented money?' },
  { label: 'Why we dream', query: 'Why do we dream?' },
  { label: 'Black holes', query: 'What exactly are black holes?' },
  { label: 'Why time speeds up', query: 'Why does time feel faster as we get older?' },
  { label: 'Colonialism', query: 'How did colonialism shape the modern world?' },
]

export function LandingPrompt() {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [value, setValue] = useState('')

  // CTAs summon this box instead of routing away: smooth-scroll to it, focus
  // it, and pulse the ring so it's obvious this is where you start.
  useEffect(() => {
    function summon() {
      const form = formRef.current
      form?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      inputRef.current?.focus({ preventScroll: true })
      if (form) {
        form.classList.remove('is-pulsing')
        void form.offsetWidth // force reflow so the animation can replay
        form.classList.add('is-pulsing')
      }
    }
    window.addEventListener(FOCUS_PROMPT_EVENT, summon)
    return () => window.removeEventListener(FOCUS_PROMPT_EVENT, summon)
  }, [])

  function go(topic: string) {
    const q = topic.trim()
    if (!q) return
    track('prompt_submitted', { query_length: q.length })
    router.push(`/preview?q=${encodeURIComponent(q)}`)
  }

  function fill(query: string) {
    setValue(query)
    inputRef.current?.focus()
  }

  return (
    <div id="start" className="flex w-full max-w-[552px] scroll-mt-24 flex-col items-center gap-3">
      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault()
          go(value)
        }}
        onAnimationEnd={() => formRef.current?.classList.remove('is-pulsing')}
        className="lp-search flex w-full items-center gap-2.5 rounded-full bg-white p-4"
      >
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="What are you curious about?"
          aria-label="What do you want to learn about?"
          autoComplete="off"
          maxLength={500}
          className="min-w-0 flex-1 bg-transparent pl-2 text-base text-ink placeholder:text-ink/50 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Start learning"
          data-active={value.trim().length > 0}
          className="lp-send flex size-8 shrink-0 items-center justify-center rounded-full"
        >
          <IconArrowUp className="lp-arrow size-4" aria-hidden={true} />
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {suggestions.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => fill(s.query)}
            className="lp-chip flex h-8 items-center justify-center rounded-full px-3"
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  )
}
