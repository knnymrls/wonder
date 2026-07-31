# Wonder

Wonder is a daily personalized learning product: each day it generates a short,
personalized article ("a daily wonder") for you, delivered in-app and via
email, SMS, and push.

## Stack

- Frontend: Next.js App Router, mobile-first PWA
- Hosting/CDN: Cloudflare Workers via OpenNext
- Backend/data/jobs: Convex (queries, mutations, actions, crons)
- Payments: Stripe Checkout + Billing
- Auth: Clerk
- AI: OpenAI SDK
- Email: Resend
- SMS: Twilio
- Push: Web Push (VAPID)
- Analytics: PostHog (capture + session replay, reverse-proxied via `/ingest`)

## Features

- Landing + preview flow (generate a sample article before signing up)
- Clerk auth (email + Google SSO) with onboarding
- Daily personalized article generation and rendering
- Interest/profile management and a personalized feed
- Stripe checkout, paywall, trial, and billing management
- Daily delivery via email, SMS, and web push (Convex crons)
- PostHog analytics and full-funnel instrumentation

## Project Docs

- Product spec: `docs/ai-learning-agent-prd.md`
- Architecture: `docs/architecture.md`
- Learning-agent architecture: `docs/learning-agent-architecture.md`
- Monetization & funnel: `docs/monetization-and-funnel.md`

## Local Development

Copy `.env.example` to `.env` and fill in the keys, then run the Next.js app and
the Convex dev deployment side by side:

```bash
npm run dev          # Next.js dev server
npm run dev:convex   # Convex dev deployment
```

Quality gates:

```bash
npm run lint
npm run typecheck
npm run build
```

## Deploy

Wonder ships to Cloudflare Workers via OpenNext.

```bash
npm run preview      # build + run the Worker locally
npm run deploy       # build + deploy
npm run deploy:prod  # deploy with production env wired in
```
