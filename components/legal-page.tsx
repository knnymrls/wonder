import type { ReactNode } from 'react'
import Link from 'next/link'
import { WonderMark } from '@/components/landing-icons'
import { LandingFooter } from '@/components/landing-footer'

/**
 * Shared chrome for the legal pages (Terms, Privacy): Wonder wordmark back-link,
 * a readable prose column, and the marketing footer. Descendant utility variants
 * style the document body so each page stays plain content.
 */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string
  updated: string
  children: ReactNode
}) {
  return (
    <div className="flex min-h-screen w-full flex-col bg-cream">
      <header className="mx-auto flex w-full max-w-3xl items-center px-6 py-6">
        <Link href="/" className="flex items-center gap-2">
          <WonderMark className="h-6 w-[31px]" aria-hidden={true} />
          <span className="text-xl font-semibold tracking-[-0.6px]">Wonder</span>
        </Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-24 pt-6">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm opacity-50">Last updated {updated}</p>
        <div
          className="mt-10 text-[15px] leading-relaxed [&_a]:underline [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:opacity-80 [&_p]:mb-4 [&_p]:opacity-80 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5"
        >
          {children}
        </div>
      </main>

      <LandingFooter />
    </div>
  )
}
