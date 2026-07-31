# Wonder Architecture

Wonder is a mobile-first web/PWA product with a narrow daily learning loop.

## Directory Shape

```txt
app/              Next.js routes, layouts, loading/error boundaries
components/       Shared UI primitives and navigation
features/         Product slices: preview, articles, profile, billing, delivery
convex/           Database, server functions, scheduled jobs, internal actions
lib/              Cross-cutting contracts and service wrappers
docs/             Product and architecture notes
```

## Route Groups

- `app/(public)`: landing, preview generation, preview article
- `app/(auth)`: signup and paywall
- `app/(app)`: logged-in Home, Article, Profile
- `app/api`: webhooks or HTTP endpoints when a provider requires Next routes

Keep product logic out of route files when it needs reuse or testing. Route files should mostly compose feature components and server/client boundaries.

## Learning Generation Agent

The article-generation agent should not live inside React components.

Recommended boundary:

```txt
Preview prompt / Daily cron
  -> Convex mutation creates or loads generation context
  -> Convex internal topic selector chooses topic
  -> Convex internal action calls OpenAI with structured-output contract
  -> Convex validates and stores article
  -> Convex internal actions send Resend email / Twilio SMS
  -> UI reads article via Convex query
```

Use `lib/ai/` for shared contracts and pure helpers:

- article input/output schema shape
- prompt version names
- topic selection policy constants
- cost/quality routing metadata

Use `convex/internal/` for trusted side effects:

- OpenAI article generation
- Resend email sending
- Twilio SMS sending
- Stripe subscription sync

## Convex Principles

- Queries: reactive reads for app screens.
- Mutations: transactional writes and authorization.
- Internal actions: external API calls and long-running/non-transactional work.
- Crons: scheduled daily generation.
- Indexes should match real screens and jobs.
- Avoid unbounded `collect()` patterns; paginate article archives and delivery logs.

## First Implementation Slices

1. Convex setup and generated guidelines.
2. Schema for users, profiles, preview sessions, articles, deliveries, feedback, subscriptions.
3. Public landing/preview state machine with anonymous preview session.
4. Internal generation action returning structured article JSON.
5. Clerk auth and preview-session attachment.
6. Stripe checkout and webhook sync.
7. Daily cron generation and Resend/Twilio delivery.
