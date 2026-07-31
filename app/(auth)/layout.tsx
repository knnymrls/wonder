import type { ReactNode } from 'react'
import { LandingNav } from '@/components/landing-nav'
import { LiquidGlassFilter } from '@/components/liquid-glass-filter'

/** Auth gate shell — the landing nav over a cream canvas. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100svh] flex-col bg-cream">
      <LiquidGlassFilter />
      <LandingNav />
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  )
}
