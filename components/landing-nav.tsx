'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { WonderMark } from '@/components/landing-icons'
import { focusHeroPrompt } from '@/lib/focus-prompt'

export function LandingNav() {
  // White over the hero gradient; flips to primary black once the nav clears
  // the gradient and floats over the light content below.
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const sentinel = document.getElementById('lp-nav-sentinel')
    let ticking = false
    const update = () => {
      ticking = false
      const top = sentinel?.getBoundingClientRect().top ?? 0
      setScrolled(top < 72)
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <nav
      aria-label="Primary"
      data-scrolled={scrolled}
      className="lp-nav fixed left-1/2 top-4 z-50 flex w-[calc(100%-2rem)] max-w-[700px] -translate-x-1/2 items-center justify-between rounded-full py-4 pl-6 pr-4"
    >
      <Link href="/" className="relative z-10 flex items-center gap-2">
        <WonderMark className="h-6 w-[31px]" aria-hidden={true} />
        <span className="text-2xl font-semibold tracking-[-1.2px]">Wonder</span>
      </Link>
      <div className="relative z-10 flex items-center gap-1">
        {/* Returning users sign back in here — no need to re-run the preview /
            "Get started" flow. Color is inherited from the nav (white over the
            hero, ink once scrolled). */}
        <Link
          href="/sign-in"
          className="flex h-9 items-center rounded-full px-3 text-sm font-medium opacity-90 transition-opacity hover:opacity-100"
        >
          Log in
        </Link>
        <a
          href="/#start"
          onClick={(event) => {
            // On the landing page the hero prompt is here to summon. Anywhere the
            // nav rides along (e.g. the auth gate) there's nothing to focus, so let
            // the link fall through to the landing page where "Get started" lives.
            if (!document.getElementById('lp-nav-sentinel')) return
            event.preventDefault()
            focusHeroPrompt()
          }}
          className="lp-nav-cta flex h-9 items-center justify-center rounded-full px-3 text-sm font-medium"
        >
          Get started
        </a>
      </div>
    </nav>
  )
}
