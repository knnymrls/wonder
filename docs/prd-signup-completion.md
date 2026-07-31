# PRD — Finish the Signup Flow: Seam · Onboarding · Account Gate

**Status:** Ready to build. Three parallel workstreams, one per agent, each on its own branch off `main`.
**Author handoff:** Kenny is orchestrating three agents. This doc is self-contained — every agent reads **§0 (shared context)** + **their workstream** + **§4 (interfaces)**. Do not read only your own section; the interfaces are where this succeeds or fails.

---

## 0. Shared context — READ THIS FIRST (all three agents)

### What Wonder is
A daily personalized learning product. A cold visitor (usually from TikTok) types a topic on the landing page, watches a live generation animation, and gets one beautiful personalized article ("a wonder") — **with no account**. That preview *is* the aha. The conversion ask comes right after.

### Where we are right now
- **The aha front-half is built** (landing input → magical generation animation → the article reveals inline → a Substack-style reader → a fixed "Create free account" pill). This lives on the `signup-flow-design` branch and is being finalized separately. **You do not rebuild any of it.** Your entry point is what happens when the user taps that pill (which links to `/sign-up`) and everything after.
- **The backend you build on (`main`) already has:** `generatePreview` (writes an anonymous, `userId`-less `source:'preview'` article), the `previewSessions` table, `users.store` (the Clerk→Convex sync that runs on first auth), `learningProfiles`, and trial `subscriptions`. Real generation works.

### The target flow (the chain you are completing)
```
anonymous preview wonder  ──tap "Create free account"──▶  [C] ACCOUNT GATE  (/sign-up)
        │                                                        │
        │  (anonymousId carried through)                         ▼  account created
        │                                                 [B] ONBOARDING  (/onboarding)
        │                                                        ▼
        └──────────────[A] SEAM runs at account creation──────▶  /home
   preserves: the preview wonder as their day-1 article + seeds their interests
```

### Grounded backend facts (verified on `main`)
- **`previewSessions`** table: `{ anonymousId: string, originalPrompt: string, selectedInterests: string[], generatedArticleId?: Id<'articles'>, convertedUserId?: Id<'users'> }`, indexed `by_anonymousId` and `by_convertedUserId`.
- **`articles`**: `userId` is **optional** (absent = anonymous preview); `source: 'preview' | 'daily' | 'deep_dive'`. To make a preview article "theirs," set `userId`.
- **`learningProfiles`**: `{ userId, interests: string[], avoidTopics: string[], depthPreference, curiosityMode, deliveryTime, emailEnabled, smsEnabled }`.
- **`generatePreview`** (convex/generation.ts) accepts an optional `anonymousId` (used for per-device rate limiting) and writes the anonymous article. Its own comment: **"NOT yet wired: … previewSession linkage."** Confirm whether it currently inserts a `previewSessions` row; if not, wiring that insert is part of Workstream A.
- **`users.store`** (convex/users.ts) runs from `<StoreUser/>` on first authenticated mount and creates the user + an **empty** `learningProfile` + a trial `subscription`. This is the hook point for the seam.
- **Auth:** Clerk (`@clerk/nextjs` v7), `ConvexProviderWithClerk`, server middleware in `proxy.ts` (Next 16 renamed `middleware.ts`→`proxy.ts`). `/sign-up` and `/sign-in` are currently Clerk's stock prebuilt components.

### Rules for all three agents
- **Branch from `origin/main`.** Suggested names: `feat/preview-seam`, `feat/onboarding`, `feat/account-gate`.
- **Stay in your lane** (file ownership map in §4). Coordinate only through the documented interfaces.
- **Design rules (Wonder):** never use shadows; solid/OKLCH colors only (no opacity-based colors); borders match the element they surround. Bricolage Grotesque for headings only; Google Sans for everything else. Warm cream `#fff7f2`, plum `#3a2150`/`#6b5587`, orange accent.
- **Convex:** backend logic in `convex/`; never leave a seed/admin mutation as a public function.
- Keep PostHog events firing where relevant (`signup_started`, `signup_completed`, `trial_started`, plus onboarding step events).

---

## A. The Seam — preserve the preview into the new account

**Owner branch:** `feat/preview-seam`. **Mostly backend (Convex) + a thin client hook.**

### Goal
When an anonymous previewer creates an account, the wonder they just fell in love with **and** the topic they typed must carry into their account — so they land on a populated `/home`, not an empty one. This is the single highest-leverage conversion fix in the funnel ("loved the preview, never built the habit" is the #1 product risk).

### Why
Today, signing up loses everything: the preview article is anonymous (`userId`-less) and `learningProfile.interests` is created empty. The user converts on a specific wonder and then sees a blank slate. Unacceptable.

### Scope (build this)
1. **Ensure a `previewSessions` row exists for every preview.** Verify `generatePreview` inserts one (`{ anonymousId, originalPrompt, selectedInterests, generatedArticleId }`); if it doesn't, wire that insert. The article it generated must be referenced by `generatedArticleId`.
2. **The `anonymousId` handoff.** A stable per-device `anonymousId` (UUID in `localStorage`, created on first landing visit) is already (or must be) passed to `generatePreview`. The **same** value must be readable at account-creation time. Define/own a tiny client util `getAnonymousId()` (create-or-read from `localStorage`) and make sure `generatePreview` receives it. (Coordinate with C — the gate must not strip it.)
3. **Claim on account creation.** Extend `users.store` (or add a `claimPreview` mutation invoked right after `store`) so that, given the `anonymousId`, it:
   - finds the matching `previewSessions` row(s) `by_anonymousId`,
   - sets `convertedUserId` on the session,
   - **re-owns the preview article**: set `article.userId = <new user>` (keep `source:'preview'`), so it becomes their day-1 read,
   - **seeds `learningProfile.interests`** from the session's `selectedInterests` + the `originalPrompt`'s topic (de-duped). This is the seed the personalization engine needs on day 1.
4. **Idempotency:** claiming twice (StrictMode, retries, multiple sessions) must not duplicate or error; a session already `convertedUserId`-set is skipped.

### Out of scope
- The onboarding quiz (B writes the rest of the profile). You only seed `interests` from the preview.
- The gate UI (C). You only consume the `anonymousId` it preserves.
- Rate-limiting, R2 cover rehosting (separate).

### Data contract you own / expose
- `getAnonymousId(): string` client util (localStorage key e.g. `wonder_anon_id`). **B and C depend on this existing and being stable.**
- The claim runs at/after `users.store`. After it completes: the user has ≥1 `source:'preview'` article with their `userId`, and `learningProfile.interests` is non-empty (when a preview existed).

### Acceptance criteria
- Generate a preview anonymously → create an account → `/home` shows that exact wonder as the first article, and the profile's `interests` contains the typed topic / selected interests. No empty-home state when a preview existed.
- A user who signs up **without** a preview (direct `/sign-up`) still works (no preview to claim → empty interests is fine; onboarding fills them).
- Claiming is idempotent and never throws on the StoreUser double-mount.

---

## B. Onboarding — the personalization seed  (KEEP THIS GENERAL)

**Owner branch:** `feat/onboarding`. **New route + data wiring. Kenny will give the screen/UX design direction — do NOT invent the final screens.**

### Goal
A short post-account step that (a) collects the personalization **seed** and (b) sets the daily-ritual expectation, sitting between account creation and `/home`. It is the moment the product "gets to know you."

### What's fixed (the contract — build this scaffold)
- **Route:** `/onboarding` (in the authenticated group). After the gate creates an account, the user lands here; on finish (or skip) → `/home`.
- **It must write to `learningProfiles`** for the current user — at minimum `interests` (merged with whatever the Seam already seeded, never blindly overwriting a non-empty seed), and it should be capable of writing `curiosityMode`, `depthPreference`, `deliveryTime`, `emailEnabled`/`smsEnabled` as design dictates.
- **It must be skippable** (a user can reach `/home` without completing it) and **safe to re-enter**.
- **Idempotent + resumable** where reasonable; never blocks the user from their wonder.
- Fire step-level analytics (`onboarding_started`, `onboarding_step`, `onboarding_completed`, `onboarding_skipped`).
- Honor the Wonder design rules (no shadows, solid/OKLCH colors, matching borders, the brand palette).

### What's INTENTIONALLY OPEN (Kenny will direct)
- The **number and content of screens**, the questions, the interaction model (chips vs. spark-tap vs. a dial vs. a quiz), the copy, the visual treatment, whether it leans playful or minimal. **Build the route + state machine + the `learningProfile` write-path as a flexible scaffold that can hold whatever screen set Kenny specifies.** Do not hard-commit a specific quiz; make adding/removing/reordering steps cheap. Leave a clearly-marked "STEPS GO HERE" seam and a couple of placeholder steps so the flow is runnable end-to-end, but expect to swap them.

### Out of scope
- The Seam's preview-claim (A). Assume `interests` may already be seeded when you arrive — **merge, don't clobber**.
- Account creation / auth (C). You assume an authenticated user exists when `/onboarding` renders.

### Acceptance criteria
- An authenticated user with no profile data can pass through `/onboarding` and reach `/home` with their `learningProfile` updated (whatever the placeholder steps collect).
- Skipping `/onboarding` lands on `/home` without error and without wiping a Seam-seeded `interests`.
- Steps can be reordered/replaced by editing one place (a steps array/registry), not by surgery across files.

---

## C. The Account Gate — low-friction account creation

**Owner branch:** `feat/account-gate`. **Repurpose `/sign-up` from Clerk's stock form into the real gate.**

### Goal
The conversion gate. Cold mobile traffic won't fill out a password form — make account creation feel like one tap, preserve the preview context through it, and hand off cleanly to onboarding.

### Scope (build this)
- **Replace the stock `<SignUp/>`** at `/sign-up` with a low-friction custom Clerk flow:
  - **Google one-tap** (Clerk `<GoogleOneTap/>` / social connection) as the primary, **email** (Clerk email-code / OTP, **no password**) as the secondary. (Apple can be deferred to the native app — note it, don't block on the $99 Apple dev account.)
  - Returning users are routed to sign-in automatically (Clerk detects the existing account).
- **Preserve the preview context through signup.** Do not strip the `anonymousId` (A's `getAnonymousId()` localStorage value must survive the Clerk redirect round-trip; it lives in `localStorage`, so just don't clear it). The post-auth redirect target is **`/onboarding`** (set `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/onboarding`, and ensure `StoreUser`/the claim has run by the time onboarding reads the profile).
- **Framing for the gate** (the screen the pill leads to): minimal, on-brand, "create your free account to keep this," not a heavy form. Honor the design rules.
- Fire `signup_started` / `signup_completed` / `trial_started`.

### Out of scope
- The onboarding screens (B). You only redirect to `/onboarding` after account creation.
- The claim/seam logic (A). You only make sure the `anonymousId` survives.
- Stripe / paywall (separate; the trial is no-card).

### Acceptance criteria
- `/sign-up` shows Google one-tap + email (no password); a new user can create an account in seconds and is redirected to `/onboarding`.
- A returning (already-registered) user attempting `/sign-up` is gracefully routed to sign-in → `/home`.
- The `anonymousId` is intact after auth, so A's claim finds the preview session.
- Clerk dashboard config needed (note for Kenny, can't be done in code): enable the Google social connection (and Apple later).

---

## 4. Interfaces & coordination (the contract between the three)

This is the part that makes parallel work safe. Honor these exactly.

### The handoff chain
`pill → /sign-up [C] → account created → /onboarding [B] → /home`, with **[A] claim running at account creation** (`users.store` / a `claimPreview` mutation fired from `StoreUser`).

### Shared seams (who depends on whom)
| Seam | Owner | Consumers | Contract |
|---|---|---|---|
| `getAnonymousId()` localStorage util | **A** | C (must not strip it), generatePreview | stable per-device UUID, key `wonder_anon_id` |
| Post-auth redirect → `/onboarding` | **C** | B (entry) | env `…SIGN_UP_FALLBACK_REDIRECT_URL=/onboarding` |
| `learningProfiles.interests` | **A seeds**, **B fills/merges** | — | B **merges**, never clobbers a non-empty seed |
| Preview article re-owned to user | **A** | /home (shows it day-1) | set `article.userId`, keep `source:'preview'` |
| `/onboarding` route exists & is skippable | **B** | C (redirects to it) | reachable by an authed user; finish/skip → `/home` |

### File ownership (avoid collisions)
- **A:** `convex/users.ts` (extend `store` / add `claimPreview`), `convex/generation.ts` (ensure previewSession insert — coordinate, it's a hot file on main), `convex/previewSessions.ts` (new if needed), a client `lib/anonymous-id.ts`, and the `StoreUser` call-site (`components/store-user.tsx`).
- **B:** `app/(app)/onboarding/**` (new), `convex/profiles.ts` (profile writes), onboarding components.
- **C:** `app/(auth)/sign-up/**`, Clerk provider/config, `.env.local` Clerk redirect vars.
- **Shared-but-fragile:** `components/store-user.tsx` — **A owns edits here**; B/C must not touch it. `convex/schema.ts` — no changes needed (tables already exist); if any agent thinks they need a schema change, flag Kenny first.

### End-to-end acceptance (the whole point)
A brand-new visitor: types a topic → sees the wonder → taps the pill → creates an account via Google one-tap (or email) → goes through onboarding → lands on `/home` **showing that wonder as day-1**, with seeded interests and a running 7-day trial. No empty states, no lost context, no password.

### Sequencing note
A and C have a tight coupling (the `anonymousId` + the claim timing). They should agree on the `getAnonymousId()` contract and the redirect target **before** writing code. B is the most independent (a new route writing to `learningProfiles`) and can start immediately against the documented contract.
