'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { GoogleOneTap, useAuth, useSignIn, useSignUp } from '@clerk/nextjs'
import { track } from '@/lib/analytics'
import { WonderMark } from '@/components/landing-icons'
import { GoogleButton } from './google-button'
import { codeOf, friendlyMessage } from './clerk-errors'

type Intent = 'sign-up' | 'sign-in'
/** Which Clerk resource is finishing the email flow — decides the redirect. */
type Resolved = 'sign-up' | 'sign-in'

const REDIRECT = { 'sign-up': '/onboarding', 'sign-in': '/home' } as const

const COPY: Record<
  Intent,
  { title: string; subtitle: string; foot: string; footLink: { href: string; label: string } }
> = {
  'sign-up': {
    title: 'Create your free account',
    subtitle: 'Keep this wonder — and get a new one in your inbox every morning.',
    foot: 'Already have an account?',
    footLink: { href: '/sign-in', label: 'Sign in' },
  },
  'sign-in': {
    title: 'Welcome back',
    subtitle: 'Sign in to pick up your daily wonder where you left off.',
    foot: 'New to Wonder?',
    footLink: { href: '/sign-up', label: 'Create an account' },
  },
}

/** Resolve a Future-API `{ error }` result, throwing the error so callers can branch. */
async function unwrap<T extends { error: unknown }>(p: Promise<T>): Promise<T> {
  const res = await p
  if (res.error) throw res.error
  return res
}

/**
 * The account gate (and its sign-in twin), passwordless by design. Google is the
 * primary path (One Tap + an explicit button); email-code is the fallback. The
 * email step tries the page's own resource first and silently transfers to the
 * other when Clerk says the identifier is on the wrong side — so a returning user
 * who lands on /sign-up still gets signed in (→ /home), and a brand-new user who
 * lands on /sign-in still gets an account (→ /onboarding). The redirect is keyed
 * on whichever resource actually completed, never on the page.
 *
 * The anonymous preview id (`wonder_anon_id` in localStorage, owned by the Seam)
 * is never read or cleared here; it simply survives, so the post-auth claim finds
 * the preview session.
 */
export function AuthFlow({ intent }: { intent: Intent }) {
  const router = useRouter()
  const { isLoaded: ready } = useAuth()
  const { signUp } = useSignUp()
  const { signIn } = useSignIn()

  const [step, setStep] = useState<'choose' | 'code'>('choose')
  const [resolved, setResolved] = useState<Resolved>(intent)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Entering the gate is the top of the signup funnel.
  useEffect(() => {
    if (intent === 'sign-up') track('signup_started')
  }, [intent])

  const copy = COPY[intent]

  // After a session is created, finalize() activates it and navigates. decorateUrl
  // handles Safari ITP (it may hand back an absolute URL we must hard-navigate to).
  function navTo(target: string) {
    return ({ session, decorateUrl }: { session: { currentTask?: unknown }; decorateUrl: (u: string) => string }) => {
      if (session?.currentTask) return // no session tasks in our config; bail safely
      const url = decorateUrl(target)
      if (url.startsWith('http')) window.location.href = url
      else router.push(url)
    }
  }

  async function continueWithGoogle() {
    if (!ready) return
    setError(null)
    try {
      // Start from this page's resource; Clerk auto-transfers if the Google
      // identity belongs to the other side. The sso-callback routes new-vs-returning.
      const resource = intent === 'sign-up' ? signUp : signIn
      await unwrap(
        resource.sso({
          strategy: 'oauth_google',
          redirectUrl: REDIRECT[intent],
          redirectCallbackUrl: `/${intent}/sso-callback`,
        }),
      )
    } catch (err) {
      setError(friendlyMessage(err))
    }
  }

  async function startSignUpCode() {
    await unwrap(signUp.create({ emailAddress: email }))
    await unwrap(signUp.verifications.sendEmailCode())
  }

  async function startSignInCode() {
    await unwrap(signIn.create({ identifier: email }))
    await unwrap(signIn.emailCode.sendCode({ emailAddress: email }))
  }

  // Returns the resource that ended up owning the verification.
  async function startEmail(from: Intent): Promise<Resolved> {
    if (from === 'sign-up') {
      try {
        await startSignUpCode()
        return 'sign-up'
      } catch (err) {
        if (codeOf(err) !== 'form_identifier_exists') throw err
        await startSignInCode() // already registered → sign them in instead
        return 'sign-in'
      }
    }
    try {
      await startSignInCode()
      return 'sign-in'
    } catch (err) {
      if (codeOf(err) !== 'form_identifier_not_found') throw err
      await startSignUpCode() // no account yet → create one
      return 'sign-up'
    }
  }

  async function sendEmailCode(e: React.FormEvent) {
    e.preventDefault()
    if (!ready || !email || busy) return
    setBusy(true)
    setError(null)
    try {
      const r = await startEmail(intent)
      setResolved(r)
      setStep('code')
    } catch (err) {
      setError(friendlyMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault()
    if (!ready || code.length < 6 || busy) return
    setBusy(true)
    setError(null)
    try {
      if (resolved === 'sign-up') {
        await unwrap(signUp.verifications.verifyEmailCode({ code }))
        if (signUp.status !== 'complete') {
          setError('That code didn’t work. Check it and try again.')
          return
        }
        track('signup_completed', { method: 'email' })
        await unwrap(signUp.finalize({ navigate: navTo(REDIRECT['sign-up']) }))
      } else {
        await unwrap(signIn.emailCode.verifyCode({ code }))
        if (signIn.status !== 'complete') {
          setError('That code didn’t work. Check it and try again.')
          return
        }
        await unwrap(signIn.finalize({ navigate: navTo(REDIRECT['sign-in']) }))
      }
    } catch (err) {
      setError(friendlyMessage(err, 'That code didn’t work. Check it and try again.'))
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setStep('choose')
    setCode('')
    setError(null)
  }

  return (
    <div className="mx-auto flex w-full max-w-[684px] flex-1 flex-col justify-center px-6 pb-16 pt-2">
      {/* Wide white card (684 column), but the form stays a comfortable width,
          centered — no border, no shadow. */}
      <div className="rounded-3xl bg-white px-6 py-8 sm:py-10">
        <div className="mx-auto flex w-full max-w-[380px] flex-col gap-6">
        <header className="flex flex-col items-center gap-3 text-center">
          <WonderMark className="h-8 w-[41px] text-plum" aria-hidden={true} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[1.7rem] font-semibold leading-tight tracking-[-0.02em] text-plum">
              {step === 'code' ? 'Check your email' : copy.title}
            </h1>
            <p className="text-[0.95rem] leading-snug text-ink/60">
              {step === 'code' ? (
                <>
                  We sent a 6-digit code to{' '}
                  {/* data-ph-mask: keep the email out of session replays. */}
                  <span className="font-semibold text-ink" data-ph-mask>
                    {email}
                  </span>
                  .
                </>
              ) : (
                copy.subtitle
              )}
            </p>
          </div>
        </header>

        {step === 'choose' ? (
          <div className="flex flex-col gap-4">
            <GoogleButton onClick={continueWithGoogle} disabled={!ready} />

            <div className="flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-card-line/70" />
              <span className="text-xs font-medium uppercase tracking-wide text-ink/40">
                or
              </span>
              <span className="h-px flex-1 bg-card-line/70" />
            </div>

            <form onSubmit={sendEmailCode} className="flex flex-col gap-3">
              <input
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                required
                placeholder="you@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-[52px] w-full rounded-2xl bg-[var(--fill-warm)] px-4 text-[1rem] text-ink outline-none placeholder:text-ink/40"
              />
              <button
                type="submit"
                disabled={!ready || busy || !email}
                className="pw-cta flex h-[52px] w-full items-center justify-center rounded-full disabled:opacity-50"
              >
                {busy ? 'One moment…' : 'Continue with email'}
              </button>
            </form>

            <p className="text-center text-[0.8rem] text-ink/45">
              No password. Free, no card — a 7-day trial starts when you do.
            </p>
          </div>
        ) : (
          <form onSubmit={verifyCode} className="flex flex-col gap-3">
            <input
              type="text"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              autoFocus
              placeholder="••••••"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="h-[56px] w-full rounded-2xl bg-[var(--fill-warm)] text-center text-[1.4rem] font-semibold tracking-[0.4em] text-ink outline-none placeholder:tracking-[0.4em] placeholder:text-ink/25"
            />
            <button
              type="submit"
              disabled={busy || code.length < 6}
              className="pw-cta flex h-[52px] w-full items-center justify-center rounded-full disabled:opacity-50"
            >
              {busy ? 'Verifying…' : 'Verify & continue'}
            </button>
            <button
              type="button"
              onClick={reset}
              className="text-center text-[0.85rem] font-medium opacity-60 underline-offset-2 hover:underline hover:opacity-100"
            >
              Use a different email
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="text-center text-[0.85rem] font-medium text-[var(--wa-accent-deep)]">
            {error}
          </p>
        )}
        </div>
      </div>

      <footer className="mt-6 text-center text-[0.9rem] text-ink/55">
        {copy.foot}{' '}
        <Link
          href={copy.footLink.href}
          className="auth-link font-semibold underline-offset-2 hover:underline"
        >
          {copy.footLink.label}
        </Link>
      </footer>

      {/* Native Google One Tap — shows when the browser supports it; routes new
          accounts to onboarding and returning users home on its own. */}
      <GoogleOneTap signUpForceRedirectUrl="/onboarding" signInForceRedirectUrl="/home" />
      {/* Required mount point for Clerk's bot/CAPTCHA challenge on sign-up. */}
      <div id="clerk-captcha" />
    </div>
  )
}
