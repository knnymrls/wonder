import type { ReactNode } from 'react'

// Pass-through. The generating screen (/preview) is a full-screen takeover with
// no site chrome; the article result (/preview/article) pulls in the header and
// footer via its own nested layout.
export default function PreviewLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
