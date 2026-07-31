import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'

// Logged-in app surfaces require auth; everything else (landing, preview,
// sign-in/up) is public.
const isProtectedRoute = createRouteMatcher([
  '/home(.*)',
  '/profile(.*)',
  '/article(.*)',
  // The gate redirects new accounts here; guarding it lets onboarding assume an
  // authenticated user (an unauthed visitor is bounced to sign-in).
  '/onboarding(.*)',
])

// Already-authed users have no reason to see the marketing page or the auth
// screens — bounce them straight to their daily wonder. Preview stays open so
// shared links still work when signed in.
const isEntryRoute = createRouteMatcher(['/', '/sign-in(.*)', '/sign-up(.*)'])

export default clerkMiddleware(async (auth, req) => {
  const { userId } = await auth()

  if (userId && isEntryRoute(req)) {
    return NextResponse.redirect(new URL('/home', req.url))
  }

  if (isProtectedRoute(req)) {
    await auth.protect()
  }
})

export const config = {
  matcher: [
    // Skip Next internals, the PostHog ingestion proxy (/ingest/*), and static
    // files, unless found in search params.
    '/((?!_next|ingest|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes.
    '/(api|trpc)(.*)',
  ],
}
