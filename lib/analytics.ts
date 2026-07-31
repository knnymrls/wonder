'use client'

import posthog from 'posthog-js'

/**
 * The product funnel, as a closed set so event names stay consistent across the
 * app (no stringly-typed drift). Add here, then call `track()`.
 */
export type AnalyticsEvent =
  // Top of the activation funnel: a prompt was submitted on the landing page
  // (before any article exists). Pairs with preview_generated / *_failed below.
  | 'prompt_submitted'
  | 'preview_generated'
  | 'preview_generation_failed'
  // Signed-out previewer tapped a "Go deeper" rabbit-hole teaser → routed to signup.
  | 'preview_deepdive_clicked'
  // Article reaction (more/less like this, too easy/deep) + optional reason.
  | 'feedback_submitted'
  | 'signup_started'
  | 'signup_completed'
  | 'trial_started'
  | 'article_viewed'
  // Reached the end of an article (feedback section scrolled into view).
  | 'article_completed'
  | 'rabbit_hole_opened'
  // Landed on an article from a delivery link (?src=email|sms|push).
  | 'notification_clicked'
  | 'paywall_viewed'
  | 'checkout_started'
  | 'manage_billing_opened'
  // Onboarding (the post-signup personalization seed). `onboarding_step` fires
  // once per screen reached; props carry the step id + index for the funnel.
  | 'onboarding_started'
  | 'onboarding_step'
  | 'onboarding_completed'
  | 'onboarding_skipped'

// Single source of truth for "PostHog is live." Every export below no-ops until
// this is true, so an event fired before init (effect-ordering on first load)
// is skipped rather than silently dropped against an unloaded instance.
let ready = false

/** Initialize PostHog once. No-op on the server or when the key isn't set. */
export function initAnalytics(): void {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  if (ready || !key || typeof window === 'undefined') return
  posthog.init(key, {
    // Reverse-proxied through our own origin (see next.config.ts rewrites) so
    // tracker blockers — which blanket-block *.posthog.com — don't drop events
    // OR session recordings. ui_host keeps deep links pointing at the real app.
    api_host: '/ingest',
    ui_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.posthog.com',
    capture_pageview: true,
    capture_pageleave: true,
    // Surface client-side JS errors in PostHog Error Tracking ($exception).
    capture_exceptions: true,
    person_profiles: 'identified_only',
    // Session replay: record everywhere so we can watch how people read articles
    // (scroll depth, where they drop, rage clicks). Text is captured so article
    // content is visible in replays; inputs are masked so we never record what
    // people type — emails, phone numbers, the search prompt, card fields.
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: '[data-ph-mask]',
    },
  })
  ready = true
}

/** Tie subsequent events to a stable person (Clerk user id). */
export function identifyUser(distinctId: string, props?: Record<string, unknown>): void {
  if (!ready) return
  posthog.identify(distinctId, props)
}

/** Clear identity on sign-out so the next session doesn't inherit it. */
export function resetAnalytics(): void {
  if (!ready) return
  posthog.reset()
}

/** Capture a funnel event. No-op until PostHog is initialized. */
export function track(event: AnalyticsEvent, props?: Record<string, unknown>): void {
  if (!ready) return
  posthog.capture(event, props)
}
