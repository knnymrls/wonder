import type { ReactNode } from 'react'

// The public group hosts the fully-custom marketing landing page (which owns
// its own nav + footer) and the preview flow (which uses the shared site
// chrome via preview/layout.tsx), so this layout stays a pass-through.
export default function PublicLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
