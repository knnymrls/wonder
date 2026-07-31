import type { Metadata, Viewport } from 'next'
import { Google_Sans } from 'next/font/google'
import './globals.css'
import { Providers } from '@/components/providers'

// The brand font — Google Sans (the clean geometric cut; not "Google Sans Flex"
// which is the expressive variant). Variable font, self-hosted by Next, latin.
const sans = Google_Sans({
  subsets: ['latin'],
  variable: '--font-google-sans',
  display: 'swap',
  // Next has no CLS-fallback metrics for this newly-published font yet, so skip
  // the (failing) auto-generated fallback rather than log a warning each build.
  adjustFontFallback: false,
})

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  ),
  title: 'Wonder',
  description: 'Learn one thing worth knowing every day.',
  manifest: '/manifest.webmanifest',
}

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
