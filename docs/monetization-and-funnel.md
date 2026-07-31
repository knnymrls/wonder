# Wonder — Monetization & Funnel (Finalized v1 Plan)

**Status:** Decision-locked with Wilson, 2026-06-22.
**Companion to:** `docs/learning-agent-architecture.md` (how the agent generates), `docs/ai-learning-agent-prd.md` (product spec).

This is the finalized business model and conversion funnel for Wonder's launch. The north-star
goal for v1 is **validation: confirm people actually use it and are willing to pay** — so the funnel
optimizes for a clean willingness-to-pay signal and rich engagement data, not raw signup volume.

---

## 1. The Funnel (locked)

```
TikTok / Reels
  -> Ungated PREVIEW: one strong, full-pipeline article (the aha) — no account, no card
  -> Create account (email, NO card) to continue
  -> 7-DAY NO-CARD FREE TRIAL of the full app
        - a daily personalized article each day (~7 articles)
        - limited rabbit-hole / "go deeper" pulls
        - email delivery + optional daily SMS
  -> Day 7 paywall: subscribe (card) to keep going
  -> PAID: $6.99/mo (or $59/yr)
```

**Why this shape:** the preview proves quality with zero friction (viral-safe for cold traffic);
the no-card trial lets the *daily habit* form before any ask (directly attacks the #1 product risk —
"loved the preview, never built the habit"); renewal at day 7 is the cleanest possible willingness-to-pay
signal. Engagement (open rate, read-through, rabbit-hole pulls) is the **leading indicator** so we can
read product-market fit before the conversion event.

**Abuse control:** trial start requires email + device/IP fingerprint to prevent trial-farming; the
strong-model preview is **rate-limited per device/IP** (see cost note §4).

---

## 2. Tiers

### Free (the trial)
- 1 ungated preview article.
- 7-day no-card trial: daily article + **up to ~5 rabbit-hole pulls** + email + optional SMS.
- Purpose: feel the daily ritual AND the paid hook (rabbit-holing) before deciding.

### Paid — single launch tier: **$6.99/mo** or **$59/yr**
- The daily personalized article (**B-tier** quality: always-grounded, multi-pass — see architecture §13).
- **Rabbit-hole / "go deeper": ~20 pulls/month** (B-tier, metered against a monthly quota).
- Email delivery + daily SMS (opt-in) + saved archive + streak/progress + profile tuning.

### Future "Wonder Pro" — ~$9.99–12.99/mo (architect for it, do NOT build yet)
- **Unlimited** rabbit-holing.
- **C-tier (top-model) depth** on dailies and/or deep-dives.
- Possibly 2 articles/day.
- This is where Wilson's "infinite, gatekept to a pricier tier" instinct lives. The A/B/C quality
  tiers in the architecture doc are exactly this ladder: standard = B, Pro = C.

---

## 3. The Rabbit-Hole Feature (the paid hook)

This **replaces** the "open custom generation" idea (which would be ChatGPT-with-email — a PRD non-goal).
Instead, the paid power-feature is **contextual depth**: from any article, pull a thread deeper.

**How it works (v1, minimal):**
- Every article's generation emits **2–3 suggested threads** as extra structured-output fields
  (`threads: [{ label, seedPrompt }]`), e.g. on a Kenyan-railways article: "→ the labor that built
  the line," "→ how India's colonial railways compare." **Emitting the offer costs ~$0** (just more
  output fields); we only pay the model when a *paid* user taps one.
- Tapping a thread runs one **on-demand generation** grounded in the parent article + chosen thread,
  producing a focused ~400–700 word expansion. **B-tier model, metered** against the monthly quota.
- **v1 = preset threads only** (no freeform text box — lower cost, no abuse surface, still magical).
  Freeform "tell me more about <aspect>" is a v1.1 extension once the mechanic is trusted.

**Why it's the right hook:**
1. It's the product's namesake — the promise is "a daily rabbit hole," the paid action is *going down it.*
2. It's grounded in the article, not open-ended chat — stays on-brand, avoids the #1 anti-pattern.
3. It's a **personalization flywheel**: what a user digs into teaches the learning profile what they
   actually care about, improving every future daily article.

**Cost:** each pull ≈ $0.012–0.015 (short generation with parent-article context). 20/mo cap → max
+$0.30/mo; typical 5–10 pulls → +$0.06–0.15/mo. The cap is the margin guardrail; heavy rabbit-holers
are the upsell target for Pro.

---

## 4. Cost & Margin Model

Uses the architecture doc's cited 2026 prices and token model. Planning estimates, not quotes.

### Per PAID user / month
| Line | Cost |
|---|---|
| 30 daily articles (B-tier) | ~$0.33 |
| Rabbit-hole pulls (B-tier, ~8/mo typical) | ~$0.10 |
| Daily SMS (opt-in, ~40% of users) | ~$0.10 |
| Email + embeddings + judge/overhead | ~$0.03 |
| **Blended COGS** | **~$0.55/mo typical, ~$0.85 heavy (max quota + SMS)** |
| Net on $6.99 after Stripe (~$0.50 fee) | ~$6.49 |
| **COGS ratio** | **~9% typical → ~13% heavy — healthy** |

### Per TRIAL user (one-time, whether or not they convert)
| Line | Cost |
|---|---|
| Preview (strong / full pipeline) | ~$0.08 |
| 7 daily articles (B-tier) | ~$0.08 |
| ~5 rabbit-hole pulls | ~$0.07 |
| SMS during trial (if opted in) | ~$0.02 |
| **Trial variable cost** | **~$0.24/trial starter** |

**CAC implication:** at a 15% trial→paid conversion, trial cost alone ≈ **~$1.60 per paid sub** (organic
TikTok traffic ≈ $0 ad cost on top). Preview-viewers who *don't* start a trial add ~$0.08 each — which is
exactly why the preview is rate-limited. Track preview → trial-start → paid as the core funnel.

---

## 5. What We're Measuring (the validation dashboard)

Leading indicators (don't wait for the day-7 conversion to learn):
- preview → trial-start rate
- daily article **open rate** and **read-through / scroll-depth**
- **rabbit-hole pulls per user** (the clearest "I'm hooked" signal)
- day-2 and day-7 retention during trial

Lagging / decision metrics:
- trial → paid conversion
- month-1 → month-2 renewal (the true willingness-to-pay signal)
- blended COGS/paid user vs the ~$0.55 target
- CAC per paid sub (trial + preview cost / conversions)

PostHog events already enumerated in the PRD; add `rabbit_hole_offered`, `rabbit_hole_pulled`,
`trial_started`, `trial_converted`, `trial_expired_unconverted`.

---

## 6. Build Implications

- **Third generation surface.** Beyond preview + daily, the rabbit-hole pull is a new on-demand,
  real-time, **quota-metered** generation path. Needs a `generateDeepDive` Convex internal action +
  a per-user monthly quota meter + the `threads` output field on the article contract.
- **Trial state machine.** Account (email) → trial (start date, no card) → day-7 transition → paywall →
  Stripe subscription. Trial users get full-but-capped access; gate rabbit-hole quota separately for
  trial (~5) vs paid (~20).
- **Stripe:** one product, monthly ($6.99) + annual ($59) prices. Card collected only at the day-7
  subscribe step. Customer portal for cancel/manage. Webhook → subscription status sync.
- **Future-proofing for Pro:** keep the quality tier (B vs C) and the rabbit-hole quota as
  config/entitlements keyed to the subscription tier, so adding "Pro" later is data, not a rewrite.

---

## 7. Defaults I Set (flag any you want different)

These are tunable knobs I picked sensible defaults for — none are blockers, all are easy to change:
- Trial length: **7 days** (Wilson-specified).
- Paid rabbit-hole quota: **20/mo**. Trial quota: **5**.
- Price: **$6.99/mo, $59/yr**. (Open to $4.99 if you'd rather optimize trial-start volume over signal.)
- Rabbit-hole v1 = **preset threads only**; freeform is v1.1.
- SMS: **daily, opt-in** (Wilson-specified), ≤1 segment, capped.
- Provider: **OpenAI primary, Claude warm fallback**, final pick by eval (architecture §3).

---

## 8. Still Genuinely Open (not blocking the build)

1. **Pro tier specifics** — exact price, what "unlimited" caps out at in practice, when to launch it
   (only after standard-tier willingness-to-pay is proven).
2. **Freeform rabbit-holing** — when to add the open "tell me more about <aspect>" input, and how to
   keep it grounded/non-abusable.
3. **Annual at launch or after** — offering $59/yr from day one boosts cash + LTV but complicates the
   trial→paid step; could add annual once monthly conversion is proven.
4. **Preview rate-limit numbers** — exact caps per device/IP and whether to gate behind email earlier.
