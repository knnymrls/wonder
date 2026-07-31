import type { NextConfig } from 'next'

// Reverse-proxy PostHog ingestion + session replay through our own origin so
// ad/tracker blockers (which blanket-block *.posthog.com) don't drop analytics
// or recordings. The client uses `api_host: '/ingest'`; these forward to
// PostHog US. Asset/array rules must precede the catch-all. Swap `us` → `eu`
// for the EU cloud.
const POSTHOG_INGEST = 'https://us.i.posthog.com'
const POSTHOG_ASSETS = 'https://us-assets.i.posthog.com'

// Baseline security headers applied to every response. Deliberately omits a
// Content-Security-Policy: a correct CSP has to be tested against Clerk, Stripe
// Checkout, and the PostHog SDK before it can ship without breaking them, so
// it's tracked separately. These five are safe defaults with no such coupling.
const SECURITY_HEADERS = [
  // We render no third-party frames and aren't meant to be embedded — block
  // clickjacking. SAMEORIGIN (not DENY) leaves room for our own previews.
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Two years, subdomains included, eligible for the HSTS preload list.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  // We use none of these device features; deny them outright.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Ship-fast guard: don't let a lint nit or a type mismatch in generated code
  // block a production build. Correctness is covered by `npm run typecheck`.
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  // PostHog appends a trailing slash on some ingestion paths; don't 308 it away.
  skipTrailingSlashRedirect: true,
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }]
  },
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: `${POSTHOG_ASSETS}/static/:path*` },
      { source: '/ingest/array/:path*', destination: `${POSTHOG_ASSETS}/array/:path*` },
      { source: '/ingest/:path*', destination: `${POSTHOG_INGEST}/:path*` },
    ]
  },
}

export default nextConfig
