import type { ReactNode } from 'react'
import { AppHeader } from '@/components/app-header'
import { StoreUser } from '@/components/store-user'
import { TrialBanner } from '@/components/trial-banner'
import { LiquidGlassFilter } from '@/components/liquid-glass-filter'

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <StoreUser />
      <LiquidGlassFilter />
      <AppHeader />
      <main className="app-main">{children}</main>
      <TrialBanner />
    </div>
  )
}
