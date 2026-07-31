'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { SignOutButton } from '@clerk/nextjs'
import { WonderMark } from '@/components/landing-icons'

// The same liquid-glass pill the landing uses (.lp-nav), with the SAME button +
// text styling as the landing nav: text links are `text-sm font-medium` at
// opacity-90 (full when active/hover), and the action is `.lp-nav-cta`. Color is
// inherited from the nav — ink here, because data-scrolled stays on (the app
// sits on light cream, no hero gradient). 3-column grid: wordmark left ·
// Home/Preferences centered · Sign out right. Route stays /profile; label is
// "Preferences".
const links = [
  { href: '/home', label: 'Home' },
  { href: '/profile', label: 'Preferences' },
]

export function AppHeader() {
  const pathname = usePathname()
  return (
    <nav
      aria-label="Primary"
      data-scrolled="true"
      className="lp-nav sticky top-4 z-50 mx-auto mt-4 grid w-[calc(100%-2rem)] max-w-[700px] grid-cols-[1fr_auto_1fr] items-center rounded-full py-4 pl-6 pr-4"
    >
      <Link
        href="/home"
        className="relative z-10 flex items-center gap-2 justify-self-start"
      >
        <WonderMark className="h-6 w-[31px]" aria-hidden={true} />
        <span className="hidden text-2xl font-semibold tracking-[-1.2px] sm:inline">
          Wonder
        </span>
      </Link>

      <div className="relative z-10 flex items-center gap-1 justify-self-center">
        {links.map((link) => {
          const active =
            pathname === link.href || pathname.startsWith(`${link.href}/`)
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? 'page' : undefined}
              className={`flex h-9 items-center rounded-full px-3 text-sm font-medium transition-opacity ${
                active ? 'opacity-100' : 'opacity-90 hover:opacity-100'
              }`}
            >
              {link.label}
            </Link>
          )
        })}
      </div>

      <div className="relative z-10 justify-self-end">
        <SignOutButton redirectUrl="/">
          <button
            type="button"
            className="lp-nav-cta flex h-9 items-center justify-center rounded-full px-3 text-sm font-medium"
          >
            Sign out
          </button>
        </SignOutButton>
      </div>
    </nav>
  )
}
