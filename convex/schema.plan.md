# Convex Schema — status

**Schema is implemented in [`schema.ts`](./schema.ts).** It typechecks standalone
against the `convex` package; no deployment is required to edit it. Convex
validates it for real on the first `npx convex dev`.

## Tables

`users`, `learningProfiles`, `previewSessions`, `articles`, `deliveries`,
`feedback`, `subscriptions`, plus the generation-internal `topicResearch` cache.

Indexes match the planned app reads (articles by user / by user+readAt, preview
sessions by anonymousId / convertedUserId, deliveries by user / article /
user+article+channel, feedback by user+article / article, subscriptions by user
/ stripeCustomerId).

## Ownership seam

- **App/data layer** owns this schema plus read queries and the non-generation
  mutations (profile edits, feedback, read-state).
- **Generation agent** writes `articles` and owns `topicResearch` (its `payload`
  shape is intentionally loose so it can evolve without a schema conflict). The
  `articles` document mirrors `GeneratedArticle` in
  `features/articles/types.ts`, so generated output renders without translation.

## Not yet done (needs Convex initialized)

Query/mutation function files import from `convex/_generated/server`, which only
exists after `npx convex dev`. That step provisions a cloud deployment and sets
`NEXT_PUBLIC_CONVEX_URL` / `CONVEX_DEPLOYMENT` — a one-time, account-bound setup
shared by both the data layer and the generation pipeline.
