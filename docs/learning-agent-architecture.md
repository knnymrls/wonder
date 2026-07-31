# Wonder Learning-Agent Architecture

**Status:** Decision-ready. Lead-architect synthesis of three designs after adversarial stress-testing,
revised 2026-06-23 after a second independent red-team + senior-architect review (see §14 for the
through-line).
**Owners:** Wilson, Kenny
**Last updated:** 2026-06-23

This is the recommended article-generation architecture for Wonder: a tier-routed,
selectively-grounded, batch-first pipeline that beats "generic" while fitting the
$0.50–0.75/user/month ceiling with honest (stress-tested) numbers — not happy-path math.

> **Wilson's directive (2026-06-22): "quality wins, find the money" + "open to switching providers."**
> §1–§11 describe the cost-disciplined baseline (the "Lean" point). Because the goal is to maximize
> quality and revisit pricing if needed — not to defend a fixed margin — read **§13 (Quality-First
> Operating Points)** as the actual decision surface. The headline finding: a large slice of quality
> upside (always-ground + a real multi-pass on the *cheap* model) is **still under the original ceiling
> at $4.99**; you only cross the wall when you put the *top* model on dailies, and that pairs cleanly
> with a $6.99 price. Provider recommendation (OpenAI primary, Claude warm fallback) stands — see §3.

---

## 1. TL;DR Recommendation

- **Tier spend by funnel stage, not by call.** Dailies (COGS) run a cheap mid-tier model on the **Batch API**; the free preview (CAC, the #1 conversion lever) runs a strong real-time model with a full multi-step pipeline. This is the single most important decision.
- **Daily generation = `gpt-5.4-mini` via Batch API** (~$0.0058 base). **Preview = `gpt-5.4` real-time** full pipeline (~$0.08). Keep the contract provider-agnostic so **Claude Haiku 4.5 / Sonnet 4.6** are config-swap fallbacks. **Never `nano` on a user-facing article body; never `Opus 4.8` anywhere.**
- **Kill the duplicating `draft` scratchpad.** All three stress tests independently flagged that a leading free-text draft makes the model emit the full article twice, ~doubling output tokens (output is ~90% of cost). Instead **reason directly into `sections[].body`** — recover the format-tax benefit at ~half the output cost.
- **Retrieval is the idea engine, not just a fact-checker (revised 2026-06-23).** Read sources *before* choosing the angle, not after — the cheapest model inventing the angle from memory is where "generic" lives. Always pull a small shared source pack (mostly free cache hits) and compose *from* it; make grounding 2-hop (one query on the topic, one on the chosen connection) since the "surprising link" is definitionally multi-hop. **Brave/Exa, not the built-in web tool. Brave is ~$0.005/query — no longer free (Feb 2026).**
- **Every article ships with a topic-relevant cover image** — fetched via APIs (Wikipedia PageImages → public-domain museum/NASA → Unsplash/Pexels), license-checked, cached to R2. A deterministic CSS/SVG cover is the never-blank backstop, not the default. NO AI image generation. See §8.5.
- **Beat generic prompt-side and for free**, then verify cheaply: forced **retrieval-grounded `angle`**, named negative-constraint **voice**, specificity-as-contract, **embedding dedup** vs the user's last 60 days, and a **split judge** on 100% of dailies — one cheap gate for *correct* (non-clichéd) and a separate gate for *interesting* (names the one surprising thing). Full rubric + best-of-N reserved for the preview.
- **Trust is the fragile thing: anchor facts, don't count snippets.** Anchor numbers/dates on sourced Wikidata + require corroboration from *distinct authoritative domains* (not 2 correlated SEO results); a cheap dedicated NLI fact-check on the fact-sensitive subset; attributed framing on contested topics. (Revised — the old "≥2 snippets" guard manufactured false confidence.)
- **Honest blended cost: ~$0.40–0.45/user/month all-in** (LLM + grounding + email + ~30% SMS opt-in), leaving real but not infinite headroom under the $0.75 ceiling. Preview CAC is tracked **separately** and **rate-limited**, because at cold TikTok conversion it is the dominant unit-economics line, not a footnote.

---

## 2. The Cost Math (real cited 2026 prices)

**Token model per ~700-word article:** ~1,500 input (≈1,100 static prefix + ~400 per-user) + ~1,100 output. Output dominates (~90% of cost), so **output $/M is the lever** and **input-side caching is a minor optimization, not a headline.**

### Daily article (COGS) — `gpt-5.4-mini` Batch ($0.375/M in, $2.25/M out)

| Line item | Cost | Notes |
|---|---|---|
| Phase-1 candidate call (mini batch, ~150 out) | $0.0004 | small; mini not nano (see §3) |
| Embeddings (5 candidates + 1 store, `text-embedding-3-small`) | $0.0001 | novelty/dedup |
| Main generation (1,500 in / 1,100 out, batch) | $0.0030 | reason-into-sections, no draft dup |
| Folded self-critique/revise (+~0.4× output) | $0.0010 | same call, one pass |
| Retry tax (~10% × ~1.8× full regen, amortized) | $0.0006 | Zod/judge fails, real-time retry |
| Grounding (blended: ~30% grounded, shared per topic/day) | $0.0015 | Brave/Exa + ~1.5k injected tokens |
| Judge (100% of dailies, 2-field cheap check, ~$0.0003) | $0.0003 | angle + opener only |
| Email (Resend) | $0.0004 | |
| **Daily subtotal (email-only)** | **~$0.0073** | comfortably under the $0.017–0.025 ceiling |
| + SMS when opted-in ($0.0079/segment, ≤160 GSM-7 chars) | +$0.0079 | opt-in only, capped to ≤1 segment |

> **Revised posture (2026-06-23):** this row reflects the original "ground only ~30%" baseline. With the
> recommended **retrieve-on-most** posture (§5) — retrieval is now the idea engine, not just insurance —
> the grounding line rises to ~$0.005 and the daily subtotal to **~$0.011** (= §13 tier B). Still shared
> per `(topic, day)` so it amortizes toward ~$0 on popular topics. Blended COGS lands ~$0.41/user/mo with
> SMS — the number to plan on.

### Preview article (CAC, not COGS) — `gpt-5.4` real-time ($2.50/M in, $15/M out)

| Line item | Cost |
|---|---|
| Grounding (Exa/built-in web search) | $0.010 |
| Full pipeline: research → outline → draft → critique → revise (multi-pass) | $0.065 |
| 100% LLM-judge gate (+ occasional regen) | $0.005 |
| **Preview total (one-time per generation)** | **~$0.08** |

### Blended monthly per paid user

| | Value |
|---|---|
| Dailies, email-only (30 × $0.0073) | $0.219 |
| SMS (assume 30% opt-in, daily, ≤1 segment: 0.30 × 30 × $0.0079) | $0.071 |
| Judge + monitoring overhead (amortized) | $0.005 |
| **Blended COGS / paid user / month** | **~$0.30 email-only → ~$0.40–0.45 with SMS** |
| **Ceiling** | **$0.50–0.75** |
| **Headroom** | **~$0.10–0.35 / user / mo** |

**Preview CAC is separate and traffic-driven.** At ~$0.08/preview and cold TikTok conversion of 2–5%, CAC = **$1.60–$4.00 per paid sub** (a meaningful fraction of the $4.55 net first month). This is why the preview is **rate-limited per device/IP** and tracked as its own line — it is *not* folded into the per-user number and it is *not* "tiny."

> **Honest note:** the per-design happy-path estimates ($0.13–0.30/mo) were ~2× optimistic. The numbers above are the *recomputed* figures (draft-dup removed, retries counted, caching not double-counted with batch). We survive the ceiling, but "comfortably" only holds email-only; **with SMS it's tight**, so SMS is opt-in and capped.

---

## 3. Model Routing

**Provider: OpenAI primary, Anthropic as a config-swap fallback.** The OpenAI SDK is already installed; `gpt-5.4-mini` batch ($0.0058) edges Haiku 4.5 batch ($0.0066); Structured Outputs is universal so the contract never locks us in. Keep a `lib/ai/` model adapter so `gpt-5.4-mini ↔ Haiku 4.5` and `gpt-5.4 ↔ Sonnet 4.6` are one-line swaps.

| Role | Model | Mode | Why |
|---|---|---|---|
| **Daily article body** (all slots, incl. the 70% direct) | `gpt-5.4-mini` | **Batch** | The article a paying user *reads* must not be the most-generic model. **nano is banned from the body.** Haiku 4.5 batch is the drop-in alt. |
| **Phase-1 topic candidates** | `gpt-5.4-mini` | Batch | Short call, but it authors the **`angle`** — the #1 anti-generic lever. Don't let the weakest model own it. (nano *was* the cheap choice; stress tests showed it produces median "surprising" angles.) |
| **Embeddings** (novelty/dedup) | `text-embedding-3-small` | real-time | ~$0.00002/string, negligible. |
| **Daily judge** (angle + opener gate, 100%) | `gpt-5.4-nano` | real-time | nano is fine for a *bookkeeping* binary check, never for authoring. |
| **Preview generation** (CAC) | `gpt-5.4` | real-time | Strong model + full pipeline; amortized across signups, not per-sub margin. Sonnet 4.6 is the equal-cost alt. |
| **Preview judge** (full rubric, 100%) | `gpt-5.4-nano` | real-time | cheap rubric scorer; blocks + regenerates on fail. |
| **Degraded-mode daily fallback** (batch SLA miss) | `gpt-5.4-mini` | real-time | ~2× batch cost on a few stragglers. **nano full-gen only for evergreen-direct as last resort**, alerted + 100%-judged. |
| **Never** | `Opus 4.8` | — | $0.066 real-time / $0.033 batch blows budget on both paths. |

**Rationale:** output tokens dominate, so output-$/M decides everything. `mini`/Haiku-class on Batch is the only combination that fits 30 dailies/mo with margin for SMS + retries. `gpt-5.4`/Sonnet fit dailies *only barely* under batch with no SMS room — so they stay on the latency-sensitive, quality-critical preview path.

---

## 4. Generation Pipeline (step by step)

Two pipelines, **one contract** (`ArticleGenerationOutput`), branch on `input.source`. All model/embedding/search calls live in `convex/internal/` actions; `lib/ai/` holds only pure logic + constants. **Generation never runs in React.**

### Daily path (COGS) — overnight Convex scheduled action, Batch API

1. **Ledger + slot pick** (`lib/ai`, pure, $0). Read the user's trailing-20 article slots (direct/adjacent/wild) and trailing-60-day topic embeddings via the `articles by userId, createdAt` index. Pick the **most under-served slot** vs the curiosity-mode-skewed target (not per-day dice).
2. **Candidate topics + idea-retrieval** (mini batch + cheap retrieval, shared per `(topic, day)`). Generate 3–5 candidate topics for the slot, then — for the front-runners — pull a small source pack from the shared cache (Wikipedia summary/“See also”, Wikidata neighborhood, a Wikipedia **pageview-spike / “on this day”** signal = free “what’s interesting now”, and one Exa/Brave snippet for fresh/niche). **The `angle` is authored *from* those snippets and must cite the specific retrieved detail that sparked it** — not invented from parametric memory. This is the core reframe: retrieval discovers the interesting angle, it doesn't just fact-check it. Returns `TopicCandidate{ topic, slot, angle, sourceDetail, factSensitive, contested }`.
3. **Novelty + selection** (`lib/ai`, free + embeddings ~$0.0001). Embed each candidate's `title+angle`; reject cosine ≥ 0.90 vs trailing-60-day history; also reject against the user's **"facts already told" set** (don't re-deliver "octopuses have three hearts" under a new topic). Pick the survivor. **Persist chosen topic + embedding *before* generation** so retries are idempotent.
4. **Deepen retrieval for the chosen angle — 2nd hop** (shared cache, ~$0.005 when uncached). Issue a second query on the *angle/connection itself* (e.g. not "Kenyan railways" but "colonial railway labor systems compared"), aiming for **source diversity**: a reference source + a primary/expert source + a contrarian/adjacent one. This is the read-before-compose pack the writer composes from. Cap at this one extra hop; one more only if a key claim comes back unsupported.
5. **Main generation FROM the source pack** (mini Batch). **Reason-first WITHOUT duplication:** the model writes prose **directly into `sections[].body`** drawing concrete specifics from the retrieved pack, then fills the short structured fields (title/subtitle/tags/takeaways/spark/email/sms/visual/threads/image intent) from that prose. No separate `draft` field. Static cache-stable prefix (system + voice + 1 gold exemplar + visual schema) before the cache breakpoint; per-user context + source pack after.
6. **Folded self-critique/revise** (same call, +~0.4× output). Final instruction: "check the article against the anti-generic rubric (specificity / non-median angle / clichéd opener / unsupported specifics); rewrite any failing section before emitting JSON." One pass, no extra round-trip.
7. **Resolve cover image** (§8.5, mostly $0, cached). Using the emitted `imageQuery` / `wikipediaTitle` / `depictable`, run the fetch chain (PageImages license-checked → PD museum → Unsplash/Pexels → deterministic CSS backstop), store bytes + license/attribution to R2.
8. **Zod validate → reject/regenerate.** Validate the discriminated-union visual + all fields. Parse/schema failure → one real-time retry → else fall back to a safe evergreen module. Never render partial junk.
9. **Split judge (100%, cheap).** Two gates on the cheap model (ideally a *different model family* than the writer, to dodge self-preference bias): (a) *correct* — angle non-median, opener non-clichéd, no contested claim stated as settled; (b) *interesting* — "name the one thing a curious, well-read person wouldn't already know"; rate 1–5. Fail either → regenerate once. (Full rubric stays sampled 5–10% for PostHog.)
10. **Factuality check on the fact-sensitive subset** (cheap NLI, see §9). Any article carrying a date/number/named-record/superlative — even one tagged evergreen — triggers a lightweight claim-vs-source verification; unsupported claims are dropped or regenerated. Catches the false-negatives the `factSensitive` flag misses.
11. **Embed shipped article + deliver.** Write history vector + "facts told" set + the **actual pipeline tier delivered**; hand to `sendEmail` (Resend) and opt-in `sendSms` (Twilio, ≤1 segment).

### Preview path (CAC) — synchronous, real-time, strong model

1. Take `originalPrompt`/interest chips. Skip slot/ledger/dedup (no history).
2. **Always ground** (Exa/built-in web search) — first-impression trust is worth ~$0.01.
3. **Full pipeline on `gpt-5.4`:** research → outline → draft → self-critique → revise.
4. **100% LLM-judge gate** (full is-this-generic rubric) → block + regenerate on fail.
5. Render live. On signup, **seed the user's first history vector from the preview topic** so paid day-1 never repeats it.

### Rabbit-hole / "go deeper" path (paid, on-demand) — the paid hook

A **third generation surface** (see `docs/monetization-and-funnel.md` §3). The paid power-feature is
**contextual depth**, NOT open custom generation (which would be the "ChatGPT with email" non-goal).

1. **Offer is free.** Every article's generation emits 2–3 suggested `threads: [{ label, seedPrompt }]`
   as extra structured-output fields (~$0 — just more output tokens). The article literally offers the
   user rabbit holes.
2. **Pull is metered.** When a *paid* user taps a thread, `generateDeepDive` runs ONE real-time B-tier
   generation grounded in the **parent article + chosen thread**, producing a focused ~400–700 word
   expansion. ~$0.012–0.015 each.
3. **Quota.** Metered against a per-user monthly entitlement (trial ~5, paid ~20, future Pro unlimited).
   The quota is the margin guardrail; heavy users are the Pro-upsell target.
4. **v1 = preset threads only** (no freeform input — lower cost, no abuse surface). Freeform
   "tell me more about <aspect>" is v1.1.
5. **Flywheel:** which threads a user pulls feeds the learning profile — the strongest personalization
   signal in the product.

### Where they diverge

| | Daily | Preview |
|---|---|---|
| Model | mini batch | gpt-5.4 real-time |
| Pipeline | single gen + folded critique | research→outline→draft→critique→revise |
| Grounding | retrieve on most + shared, 2-hop | always, strong |
| Judge | split correct/interesting, 100% (+5–10% full sample) | full rubric + best-of-N, 100%, blocking |
| Topic selection | ledger + phase-1 + dedup | direct from prompt, max "whoa" |
| Cost frame | COGS, ~$0.0073 | CAC, ~$0.08 |

---

## 5. Grounding Decision

**Revised 2026-06-23.** The original plan grounded only the fact-sensitive ~30% and treated retrieval as
insurance against being *wrong*. Two independent reviews converged on the same correction: for a product
whose promise is *surprise*, **retrieval is the idea-generation engine** and should run on *most* articles,
*before* the angle is chosen. "Quality wins, find the money" makes this affordable because retrieval is
shared per `(topic, day)` — at scale the marginal cost rounds to ~$0.

**Three layers, blended:**
- **Facts layer (free): Wikipedia + Wikidata.** Anchors dates/numbers/names. Wikipedia prose + “See also” for texture; Wikidata for structured facts and visual data. ~80% of topics need nothing else.
- **Freshness + discovery layer (paid, cheap): Brave (~$0.005/query) or Exa (~$0.007, bundles content).** For recency, long-tail coverage, and — crucially — *surprising angles*. Run on most articles, not just fact-sensitive ones. **Brave killed its free tier (Feb 2026); budget $0.005/query, not $0.** NOT the built-in web-search tool (~$0.013–0.014, 2–3× more, uncapped input).
- **Voice layer: the LLM.** Owns the angle, connections, prose. Sources fact-check and inspire the article; they don't write it. Over-grounding on Wikipedia makes articles *sound* like Wikipedia — its own kind of generic.

**Make it 2-hop, not single-shot.** Hop 1 grounds the topic and seeds the angle (§4 step 2); hop 2 queries the *chosen angle/connection* (§4 step 4). A single search on the topic can't surface the cross-domain link that makes the article interesting — that's definitionally multi-hop. One extra hop only if a key claim is unsupported. Aim for **source diversity** (reference + primary/expert + contrarian) so an article is never one-source regurgitation.

**Trust: anchor facts, don't count snippets (revised).** The old "≥2 corroborating snippets" guard is unsafe — web results are *correlated* (SEO/AI spam syndicates the same wrong number), so two agreeing snippets can both trace to one bad source. Instead:
- **Anchor numbers/dates/records on Wikidata/Wikipedia first**; let web search only *update* an anchored value, never *originate* one. Show "as of [date]" provenance.
- When corroboration is needed, require **≥2 distinct, ranked-authoritative domains** (Exa supports domain filtering), not 2 results.
- **Wikidata itself is crowd-maintained and ~40% of references are weak** — only surface a Wikidata value in a *visual* if the statement carries a `reference` (filter `prov:wasDerivedFrom` in SPARQL); drop unsourced values rather than display them with false authority.
- **A cheap dedicated fact-checker** (MiniCheck-class NLI, §9) runs on the fact-sensitive subset + any article with a checkable claim — prompt-based "omit, don't invent" is too soft for a learning product (~1 in 4 LLM claims fails source verification).
- If retrieval is weak/contradictory, **drop the topic and reselect** rather than ship evasive or hallucinated copy.

**Contested topics need explicit handling (new).** The novelty quotas + the no-hedge voice will otherwise state a contested claim as settled fact in a confident tone — a brand-existential screenshot. Phase-1 emits a `contested` flag; on `contested=true`: relax the no-hedge constraint and *require attributed framing* ("the dominant view is X, though Y…"), require opposing-domain sources, and drop-and-reselect on live political/medical controversy.

**Non-English / regional topics (new).** English-skewed indexes + English embeddings silently degrade these. Detect topic language at phase-1 → search in-language, always-ground (don't gate), and sample into the full-rubric judge at a higher rate so the quality gap is visible.

**Preview always grounds** with the strong path (~$0.01) — CAC, worth it.

**Cost impact:** with retrieval on most dailies but shared per `(topic, day)`, blended grounding is ~$0.005–0.008/article and amortizes toward ~$0 on popular topics; cold long-tail topics are the ~$0.005–0.007 unshared case. Trivial under "quality wins," and it's now buying *interestingness*, not just accuracy.

---

## 6. Topic Selection + Novelty/Dedup + Cold Start

**Hybrid: cheap LLM for creative candidates, deterministic code for mix + novelty.** The LLM is great at surfacing surprising adjacencies and terrible at remembering what it wrote 40 days ago — so split those jobs.

**Mix enforcement = rolling ledger, not dice.** Track direct/adjacent/wild counts over the trailing ~20 articles; each day pick the most under-served slot vs target. `curiosityMode` skews the target: `comfort_zone` ≈ 85/12/3, `adjacent` = 70/20/10 (default `defaultTopicMix`), `wild` ≈ 50/30/20. The 20/10 quotas are *structural*, guaranteeing a steady drip of surprising adjacencies.

**Candidates = phase-1 mini call + idea-retrieval (revised 2026-06-23).** Generate 3–5 candidates, then author the `angle` *from retrieved snippets*, not from parametric memory — the angle must cite the specific `sourceDetail` that sparked it (§4 step 2, §5). This is the single highest-leverage quality change: the cheapest model was previously inventing the most important output. Free signals worth pulling: Wikipedia **pageview spikes** + "on this day" (a real, $0 indicator that a topic is interesting *right now*). Extend `TopicCandidate` with `slot`, `angle`, `sourceDetail`, `factSensitive`, `contested`, `embedding?: number[]`. Kept separate from generation so novelty rejection happens *before* paying for a body.

**Novelty = embeddings + cosine, not "be original" prompting.**
- Embed candidate `title+angle`; reject **cosine ≥ 0.90** vs the user's trailing-60-day history vectors.
- Feed the top-3 most-similar past angles back into the generator as an explicit "avoid these" list (code rejects, prompt steers).
- Store vectors as plain `number[]` arrays on `articles` rows; ~365/user/year → in-memory cosine in a Convex query. **No external vector DB.** `text-embedding-3-small` is fine for in-house dedup at this scale — no need for a frontier embedding model here.
- **Promote structure/voice dedup from monitor to soft gate (revised).** Title+angle cosine catches duplicate *subjects*, not the real churn driver — "different topics, but it all *feels* the same." Enforce in code, not prompt: rotate among N opener archetypes + N section-shape templates per user so the same skeleton can't recur within N articles. Also maintain a **"facts already told" set** (key entities/claims from past takeaways) and reject a candidate that would re-deliver the same punchline under a new topic. Track per-user average pairwise *body* similarity as a shipped monotony alert. These are P1 retention levers, not week-2 nice-to-haves.

**Cold start (preview + first paid days).** Branch on `source`. Preview skips phase-1, uses the strong model, seeds history vector #1 from the preview topic. **First ~5 paid days (thin history):** weight toward direct interests (highest hit-rate, lowest "random" churn risk), ramp adjacent/wild as signal accrues. **Preview→daily cliff (the expensive failure):** to keep the paid product from feeling a tier below the spectacular preview, **run the full strong pipeline on day 1, day 7, then weekly** as a periodic "re-up," tied to a retention metric. Single-chip users: drive adjacency expansion off the one seed rather than repeating it.

---

## 7. Caching, Batching & Cost Controls

Three independent levers — but **do not double-count them in the budget.**

1. **Batch API (50% off in+out) on all dailies.** Dailies are generated overnight and delivered next morning → zero latency sensitivity. This is the dominant lever; halves the generation line. Preview stays real-time (latency = conversion).
2. **Prompt caching (~90% off the input portion) on the static prefix** (system + voice + 1 gold exemplar + visual schema, byte-stable, before the breakpoint; per-user context after). **Reality check:** input is only ~8% of per-article cost, so this saves <$0.0006/article — a *minor* optimization, not a headline. Worse, **overnight batch traffic rarely warms the cache** (short TTL, one nightly run), so **plan the budget at full input price** and treat any cache hits as upside. Version the prefix (`promptVersion`) and assert byte-stability in CI.
3. **Shared topic-research cache** (per topic/day, §5) — collapses grounding per-user toward $0 at scale.
4. **Deferred to v2: shared "topic modules" (cached bodies)** for high-overlap *direct-interest* topics only — generate the body once, re-frame per user. Keep adjacent/wild strictly per-user to protect surprise. Adds cache-invalidation + cross-user dedup complexity; not needed to ship. Reuse the same machinery as the parse-failure fallback article.

**Two scale corrections (2026-06-23 review):**

5. **Never hit Wikidata's live SPARQL endpoint per-article at scale.** WDQS has a hard 60s timeout, **max 5 parallel queries per IP**, a processing-time budget, and 429/ban risk for non-compliant clients — and your cron fans out from one Convex egress IP. Resolve all Wikidata visual data **through the shared `(topicKey, day)` cache** (pre-resolve at topic-pick time, not at render fan-out), with backoff + a descriptive `User-Agent`. This is "fine at launch, broken at month 3" if hit live. Consider a small local mirror for the entity types you visualize most.
6. **Batch's 24h window is a max, not a guarantee — batches that miss it expire and are cancelled.** As the base grows and the §13 B/C tiers add tokens per job, heavy nights silently push an increasing fraction of users to the degraded real-time fallback. Mitigate: store the **actual pipeline tier each user received** (not just `generationModel`) and alert on degraded-delivery rate; submit smaller batches with a large buffer; **pre-generate a 1-day buffer** so a missed batch delays nothing user-visible.

**Budgeting rule:** pick **Batch (50%)** as the conservative planning number; treat prompt-cache savings as upside. Instrument actual batch cache-hit rate before trusting anything tighter than ~$0.40–0.45/user/mo.

---

## 8. Output & Presentation Contract

Extend `lib/ai/article-contract.ts` (`ArticleGenerationOutput`). Zod-validate in the Convex action; reject + regenerate on failure.

**Changes:**

1. **Add required `angle: string`** (carried from the chosen `TopicCandidate`) so the contract enforces a non-median lens.
2. **NO leading `draft` field.** Reason directly into `sections[].body` (§4 step 5). This is a deliberate reversal of all three source designs — it halves the dominant output-token line while keeping the format-tax benefit.
3. **Replace `visual.data: unknown` with a Zod discriminated union** keyed on the existing `ArticleVisualType` (`'timeline' | 'comparison_table' | 'causal_chain' | 'concept_map'`):
   - `timeline` → `{ events: { date: string; label: string; detail: string }[] }`
   - `comparison_table` → `{ columns: string[]; rows: { label: string; cells: string[] }[] }`
   - `causal_chain` → `{ steps: { cause: string; effect: string }[] }`
   - `concept_map` → `{ nodes: { id: string; label: string }[]; edges: { from: string; to: string; relation: string }[] }`
   This is the ONE place tight constrained output is unambiguously worth it. **`visual` stays optional** — the model emits it only when the topic genuinely has tabular/temporal/causal structure (forcing one onto every article produces filler). **Lower temperature on the structured-emission portion** to cut parse-failure rate; keep creativity in the prose.
4. **Enforce SMS in the schema:** `smsPreview` ≤ 160 GSM-7 chars, reject non-GSM characters (emoji drop the limit to 70 and double the segment). Validate in Zod.
5. **Add `threads: { label: string; seedPrompt: string }[]` (2–3 items)** — the suggested rabbit-hole
   pulls that power the paid "go deeper" feature (monetization doc §3). Emitting them is ~free; they're
   the seed input to `generateDeepDive`. Deep-dive output reuses this same contract (shorter body, no
   nested `threads` required at depth ≥1).
6. **Add cover-image intent** (free output fields, drive §8.5): `imageQuery: string` (2–4 word visual noun phrase — the depictable subject, NOT the title), `wikipediaTitle?: string` (exact article title if the topic maps to one), `depictable: boolean` (is there a concrete real-world subject worth a photo — if false, go straight to the deterministic cover), `imageCategory` (history/science/culture/ai/psychology/design — keys the deterministic palette).
7. **Carry `angle` + `sourceDetail` + `contested`** from the chosen `TopicCandidate` (§6) so the contract records the retrieval-grounded lens and contested-topic flag.
8. Keep existing fields: `title, subtitle, topic, tags, readingTimeMinutes, sections[], takeaways[], conversationSpark, emailSubject`.

**Structured visuals (NO generated images, per PRD).** The model emits typed *data only*; four deterministic React renderers in `features/articles/` (`<Timeline>`, `<ComparisonTable>`, `<CausalChain>`, `<ConceptMap>`, SVG/CSS, no raster) map 1:1 to the union. **Populate from sourced Wikidata where possible** (§5): only render a value that carries a `reference`, and stamp "as of [date]" provenance under the visual — a wrong/stale number in a clean table is exactly the trust-breaking screenshot. All channels derive from the same JSON: web (full render), `emailSubject` + sectioned HTML (Resend), `smsPreview` (Twilio). Store `generationModel` + `generationCostEstimate` + the actual delivered tier on the article row for cost tracking and the "preview cost per conversion" metric.

---

## 8.5 Cover Images

**Every article ships with a topic-relevant cover.** Real photos are the goal; the deterministic cover is the never-blank backstop, not the default. **No AI image generation** (PRD non-goal + cost). Use APIs, not a scraper — the APIs return the image *and* its license; raw HTML scraping is more fragile and tells you nothing about reuse rights.

**Fetch chain** (resolved once at generation time, §4 step 7, keyed off the emitted image intent):
1. **Wikipedia PageImages** lead image (`prop=pageimages`, defaults to free-licensed) — usually the most topic-relevant. **Then verify via Commons `imageinfo` extmetadata and fail closed:** accept only `pd`/`cc0` (and `cc-by`/`cc-by-sa` with rendered attribution); reject anything `NonFree`, restricted, missing-on-Commons (= local fair-use file), or unknown. Wikipedia lead images are *frequently* fair-use (logos, posters, covers) and illegal to reuse — this one check is the whole landmine.
2. **Public-domain institutional APIs** for art/history/science/space: Met Open Access, Art Institute of Chicago, Smithsonian, NASA — true CC0, no attribution UI needed. Prefer these over general Commons (cleaner provenance; never auto-use Flickr/YouTube-origin Commons files).
3. **Editorial stock** — Unsplash or Pexels search on `imageQuery`. Always returns something attractive. (Unsplash: fire the download-trigger ping + show photographer attribution with UTM; serve via their CDN — the one source you do *not* rehost.)
4. **Deterministic CSS/SVG cover** — the always-succeeds floor and the *preferred* choice when `depictable=false`. Hash topic → palette + geometry, color-keyed by `imageCategory`, topic title in Bricolage Grotesque. A wall of these reads as intentional/premium; mismatched stock reads as a content farm.

**Operational:** download bytes once → **cache to Cloudflare R2** (`covers/{articleId}`), never hotlink Wikimedia (etiquette + resilience); set a descriptive `User-Agent`; persist `{ source, sourceUrl, storageKey, license, attributionHtml, attributionRequired }` on the article. One small attribution caption slot, empty for CC0/PD/deterministic.

**MVP shortcut:** PageImages (license-checked) + Unsplash fallback + deterministic backstop covers the vast majority with real photos. The license check is a few lines and ships in v1 — it's cheap insurance against commercial misuse, not a reason to defer.

---

## 9. Quality System (beat generic + eval + factuality)

**Anti-generic is won prompt-side and mostly free**, ranked by impact-per-cost:

1. **Forced `angle`** (largest lever, ~$0) — a specific non-obvious lens the generator must honor, authored by the **mini** phase-1 model (not nano).
2. **Named negative-constraint voice persona** (`lib/ai/voice.ts`, ~$0) — a tone PLUS an explicit "never do this" list ("never open with 'Have you ever wondered', never 'In conclusion', no listicle hedging, no throat-clearing"). Negative constraints beat positive adjectives.
3. **"Surprising connection" instruction** (~$0) — require ≥1 non-obvious link to another of the user's interests or a distant domain.
4. **Reason-into-sections** (~$0) — recovers the 10–15% JSON format tax without the draft-duplication cost.
5. **Specificity-as-contract** (~$0) — ≥1 concrete, checkable, durable fact/named example/date per section; gives the judge something to check.
6. **Gold exemplar in the cached prefix** (≈$0 amortized) — locks tone.
7. **Embedding dedup + structural/voice monitor** (~$0.0001) — deterministic non-repetition (§6).
8. **One folded self-critique pass on dailies**; full research→outline→draft→critique→revise reserved for the preview.

**Split LLM-as-judge — gate "correct" AND "interesting" separately (revised 2026-06-23):**
- **Dailies: 100% split gate** on the cheap model. (a) *Correct* — angle non-median? opener non-clichéd? contested claim not stated as settled? (b) *Interesting* — "name the one fact/connection a curious, well-read person wouldn't already know," rate surprise 1–5. Checking absence-of-badness alone never *measures* the core promise; interestingness is a positive property and needs its own gate. Fail either → regenerate once. ~$0.0004.
- **Use a different model family as judge than as writer** (e.g. write `gpt-5.4-mini`, judge on Haiku 4.5) to dodge self-preference bias. Costs nothing extra — you're paying for the judge call regardless.
- **Best-of-N on high-stakes only** (preview, day 1/7, weekly re-up): generate 2–3 independent drafts at different angles/temperatures, let the surprise-judge pick the winner. More reliable than self-critique, which converges to cheap-model consensus. ~2–3× gen cost *on the sampled fraction only* — fractions of a cent on mini batch.
- **Dailies: 5–10% full-rubric sample** → PostHog monitoring/alerting only.
- **Preview: 100% full-rubric blocking gate** → regenerate on fail.
- Judge is a **coarse gate, not a precise score** (≈85% human agreement, ~40% position bias, ~15% verbosity bias) — score candidates independently, don't rank head-to-head.

**Factuality guardrails — a real checker, not just a prompt (revised, §5):** anchor numbers/dates on sourced Wikidata; corroborate from *distinct authoritative domains*, not 2 correlated snippets; only surface referenced Wikidata values in visuals. Add a **cheap dedicated NLI fact-checker** (MiniCheck-class, ~$0 self-hosted) on the fact-sensitive subset + any article containing a date/number/record/superlative (regex-triggered, even if tagged evergreen — that's where the dangerous false-negatives hide). ~1 in 4 ungated LLM claims fails source verification, so prompt-based "omit, don't invent" alone is too soft for a trust product. Track `factSensitive` false-negative rate as a first-class metric.

**Contested-topic guard (new, §5):** on `contested=true`, require attributed framing + opposing-domain sources, relax the no-hedge voice, and drop-and-reselect on live political/medical controversy. The judge gates on "is a contested claim stated as settled?"

**Critique-strength caveat (stress-tested):** a cheap critic on a cheap draft converges on cheap-model consensus. The folded critique is a *light* lift — A/B-measure it, and lean on the structural levers (retrieval-grounded angle / voice / specificity / dedup) + the split judge + best-of-N as the real anti-generic backbone.

---

## 10. Mapping onto Convex / lib/ai

**`lib/ai/` (pure, no provider calls):**
- `article-contract.ts` — extended `ArticleGenerationOutput` (+`angle`, discriminated-union `visual`, SMS constraints) + Zod schema.
- `topic-selection.ts` — extend `TopicCandidate` (`slot`, `angle`, `factSensitive`, `embedding?`); ledger-selection fn, cosine helper, mix constants per curiosity mode, angle library, structural-fingerprint helper.
- `voice.ts` — persona + negative-constraint list.
- `prompt.ts` — cache-stable prefix builder + `promptVersion`.
- `grounding-policy.ts` — `factSensitive` classification constants.

**`convex/internal/` (trusted side effects, the only place the OpenAI SDK is touched):**
- `generation.ts` — `runDailyBatch` (scheduled) + `generatePreview` + `generateDeepDive`; generation + folded critique + best-of-N on high-stakes.
- `topic.ts` — phase-1 candidate call + retrieval-grounded angle + selection orchestration.
- `embeddings.ts` — embedding calls + dedup + "facts told" set.
- `grounding.ts` — Wikipedia/Wikidata + Brave/Exa fetch, 2-hop, source-diversity, `topicResearch` cache read/write (also holds pre-resolved Wikidata visual data, §7).
- `images.ts` — cover fetch chain + Commons license check + R2 store (§8.5).
- `factcheck.ts` — NLI claim verification on the fact-sensitive subset (§9).
- `judge.ts` — split correct/interesting gate (cross-family) + sampled/preview rubric.
- `delivery.ts` — `sendEmail` (Resend), `sendSms` (Twilio).

**Crons & data:**
- Nightly cron (`convex/crons.ts`, TZ-bucketed ~02:00) fans out `runDailyBatch` per active subscriber; submits one Batch job the prior evening with a 12–24h buffer; a deadline-based fallback flips stragglers to real-time mini before the delivery window.
- Tables: `articles` (with embedding `number[]`, `generationModel`, `generationCostEstimate`), `topicResearch` keyed `(topicKey, day)`, `deliveries`. Use the `articles by userId, createdAt` index for the trailing-window reads.
- Preview action is invoked live from the landing route (rate-limited per device/IP, see §12).

---

## 11. Phased Build Order (de-risk the preview conversion moment first)

1. **Contract + renderers + cover.** Extend `article-contract.ts` (+`angle`, `sourceDetail`, discriminated-union visual, SMS limits, `threads`, image-intent fields). Build the four React visual renderers + the deterministic CSS cover. *Unblocks everything; cheapest to get right early.*
2. **Retrieval layer (now foundational, not an add-on).** `grounding.ts`: Wikipedia/Wikidata + Brave/Exa, 2-hop, shared `(topic, day)` cache, source diversity. Retrieval-grounded angle authoring. This moved up because it's the core quality engine, not insurance.
3. **Preview path end-to-end.** `generatePreview` on `gpt-5.4`: retrieve → full pipeline → cover → 100% split judge + best-of-N → render live. **The conversion moment and biggest quality lever — ship first, tune hardest.** Rate-limit + cache per interest-set from day one.
4. **Voice + anti-generic prompt kit.** `voice.ts`, opener-archetype rotation, specificity contract, reason-into-sections. Validate against the preview before touching dailies.
5. **Daily generation (single-user, real-time first).** `gpt-5.4-mini`, contract-valid, retrieve-from-pack + folded critique + 100% split judge + cover fetch. Measure first-pass valid+pass rate and true output-token count before optimizing.
6. **Topic selection + novelty.** Ledger, candidates, embedding dedup, opener/skeleton rotation gate, "facts told" set, cold-start weighting.
7. **Trust layer.** `factcheck.ts` NLI on fact-sensitive + claim-triggered; Wikidata referenced-value filter; contested-topic handling; non-English routing.
8. **Batch + scheduling.** Move dailies to Batch + nightly cron + buffer day + degraded-tier logging/alert. Instrument per-article cost + delivered-tier in PostHog.
9. **Image hardening + delivery.** Full cover chain (PD museum + Unsplash + Commons license check) + R2; Resend; Twilio (opt-in, ≤1 segment).
10. **v2 deferrals:** shared topic-module/cached-body optimization; reranker between retrieval and compose; deeper cross-history dedup; freeform rabbit-holing.

---

## 12. Open Questions / Decisions for Wilson

1. **Preview rate-limiting policy.** What's the cap per device/IP/anonymousId, and do we gate the strong-model preview behind a lightweight email capture? At cold conversion, uncapped preview spend scales with *traffic*, not signups — this is the biggest unit-economics risk. **Decision needed before launch.**
2. **SMS scope.** Every opted-in daily (~$0.07/user/mo) vs. only the best 2–3 articles/week (~$0.01)? The latter makes SMS a rounding error and protects the ceiling. Recommend **best-of-week** unless retention data says daily SMS drives habit.
3. **Provider lock.** Default OpenAI (`gpt-5.4-mini` / `gpt-5.4`). Confirm we keep the Anthropic adapter warm (Haiku 4.5 / Sonnet 4.6) as a price-shift hedge, or commit fully to OpenAI to simplify.
4. **Critique pass — keep or cut on dailies?** It's a light lift on a cheap draft. Recommend **ship it but A/B its lift** in week 2; cut if the judge pass-rate delta is < a few points (the budget allows keeping it either way).
5. **Periodic strong-model "re-up" cadence.** Day 1 / 7 / weekly is a guess. Confirm against early retention curves — the preview→daily quality cliff is the most likely churn driver and the re-up is the mitigation.
6. **Grounding for niche/long-tail interests.** Accept bimodal cost (~$0.005 unshared) for power users, or skip grounding on niche-evergreen and rely on parametric? Recommend **skip-if-niche-evergreen**, ground-if-niche-fact-sensitive.
7. **Cosine threshold + structural-fingerprint tuning.** 0.90 on title+angle is a starting point; the structural/voice monitor needs a labeled sample to set its alert threshold. Plan a 2-week tuning window post-launch.
8. **Preview model spend.** `gpt-5.4` at ~$0.08 vs a slightly cheaper Sonnet-4.6 path — measure conversion lift of the strong preview vs cost before committing; the preview is the one place over-spending is correct *only if* it actually moves conversion.
9. **Cover-image license check in MVP — confirmed in.** Ship PageImages + Unsplash fallback + deterministic backstop *with* the Commons license check from v1 (a few lines; cheap insurance against commercial misuse). Flag if you'd rather defer the check and accept the (small but real) risk for the very first build.
10. **Retrieval breadth.** Default to retrieving on *most* dailies (idea-discovery), or only the fact-sensitive subset to start and widen later? Recommend **most**, since it's cheap via the shared cache and it's the main quality lever — but it's the one change that most increases moving parts at launch.
11. **MiniCheck hosting.** Self-host the NLI checker (fractions of a cent, some ops) vs approximate with a `nano` "is each sentence supported? y/n" pass (cheaper to build, less reliable) for v1? Recommend the `nano` approximation at launch, real NLI once volume justifies the ops.
12. **Fact-checker / judge provider.** Running the judge on a *different* family (Haiku) than the writer (gpt-5.4-mini) needs both adapters live from the start — confirm that's acceptable v1 scope vs single-provider simplicity.

---

## 13. Quality-First Operating Points (per Wilson's "quality wins, find the money")

§1–§11 tuned for the ceiling. Given the directive to **maximize quality and treat price as adjustable**,
here is the actual decision surface: three operating points for the **daily** path (the preview already
runs the full strong pipeline and is unaffected). All numbers use the same token model as §2 (~1,500 in /
~1,100 out per generation pass) and **Batch (50%-off) prices**, so they're directly comparable to the
cost table above — planning estimates, not quotes.

| | **A — Lean (§1 baseline)** | **B — Balanced (recommended)** | **C — Quality-maxed** |
|---|---|---|---|
| Daily model | `gpt-5.4-mini` batch | `gpt-5.4-mini` batch | **`gpt-5.4` batch** |
| Grounding | selective (~30%) | **always** (100%, still shared per topic/day) | **always** |
| Pipeline | single gen + folded critique | **true 2-pass** (draft → separate critique→revise) | **full** research→outline→draft→critique→revise |
| Daily judge | 2-field, 100% | full rubric, 100% blocking | full rubric, 100% blocking |
| **Per daily** | **~$0.0073** | **~$0.011** | **~$0.027** |
| **Dailies/mo (×30)** | ~$0.22 | ~$0.33 | ~$0.83 |
| **+ SMS (30% opt-in, daily)** | ~$0.30 total | ~$0.41 total | ~$0.90 total |
| **vs $0.75 ceiling** | way under | **under** | **over (~+$0.15)** |
| **Price that works** | $4.99 (COGS ~7%) | **$4.99 (COGS ~9%)** | **$6.99 (COGS ~14%)** — or $4.99 at ~20% COGS, survivable but tight |

**The load-bearing insight:** the jump from A→B is **nearly free quality** — always-grounding (which
mostly hits the shared per-(topic,day) cache anyway) plus a *real* two-pass instead of the folded
single-pass roughly doubles the quality work for ~+$0.11/user/mo and **still clears the original ceiling
at the current $4.99 price.** There is no good reason to ship A over B. Do B.

**A→C is where "find the money" actually bites.** Putting the **top model** (`gpt-5.4` / Sonnet 4.6) on
the article a paying user reads every day is the single biggest remaining quality lever, and it's the one
thing that pushes blended COGS past $0.75. At **$6.99/mo** the math is healthy (COGS ~14%, net ~$6.49);
at $4.99 it's a ~20% COGS line — survivable, but it eats the headroom you'd want for retries, SMS, and
the periodic strong-model re-up (§6). **Recommendation: launch on B at $4.99, A/B the C-tier daily model
against B on a paid cohort, and if C measurably lifts retention/perceived quality, move price to $6.99
and ship C.** That sequencing lets the data — not a guess — justify both the spend and the price.

**Provider angle (per "open to switching"):** the table assumes OpenAI. Claude is a one-config swap
(§3): `gpt-5.4-mini ↔ Haiku 4.5` for B, `gpt-5.4 ↔ Sonnet 4.6` for C. They're within ~10% on price;
pick on *output quality for this voice*, which is an eval question, not a pricing one. Keep both adapters
warm and let a head-to-head eval on real Wonder prompts decide — don't lock the provider on SDK
convenience alone.

**What does NOT change with budget:** the structural anti-generic backbone (forced `angle`, negative-
constraint voice, specificity-as-contract, embedding dedup, §6/§9) is ~free and is the *real* quality
driver at every tier. More money buys grounding accuracy and a stronger writer — it does **not** buy you
out of getting the prompt architecture right. Spend on B/C *on top of* the backbone, never instead of it.

---

## 14. Through-line from the 2026-06-23 Independent Review

A second pass — an adversarial red-team plus a senior-architect review, run independently — converged on
one thesis: **the original plan used retrieval to keep articles from being *wrong*; for a product whose
promise is *surprise*, retrieval should be the engine that finds what's *interesting*.** That reframe drove
the revisions threaded through §4–§9. The deltas, in priority order:

1. **Retrieval before the angle, not after** (§4, §5, §6). Read sources first; author the angle *from* a
   specific retrieved detail. The cheapest model inventing the angle from memory was the single weakest
   link in the quality story. Highest-leverage change in the doc.
2. **2-hop, source-diverse retrieval** (§5). The "surprising connection" is definitionally multi-hop; a
   single topic search can't find it. Second hop targets the angle; aim for reference + primary + contrarian.
3. **Anchor facts, don't count snippets** (§5, §9). Correlated web results make "≥2 snippets" false comfort.
   Anchor on sourced Wikidata, corroborate across *distinct authoritative domains*, add a cheap NLI checker,
   only surface *referenced* Wikidata values in visuals.
4. **Split the judge** (§9). Add an explicit "is this interesting/surprising" gate beside the "is this
   clichéd" one, on a *different* model family; best-of-N on high-stakes articles.
5. **Cover images, done right** (§8.5). Real topic photos via APIs with a fail-closed Commons license check;
   deterministic CSS cover as the never-blank floor. Use APIs, not a scraper.
6. **Contested + non-English handling** (§5, §9). Attributed framing on contested claims; in-language,
   always-grounded retrieval for regional topics — both currently silent failure modes.
7. **Scale corrections** (§7): Brave is no longer free ($0.005/query); never hit Wikidata's live SPARQL
   per-article (route via the shared cache); batch's 24h window can expire (log the delivered tier, keep a
   buffer day).

What the review explicitly endorsed keeping: funnel-staged spend, reason-into-sections (no draft dup), the
shared `(topic, day)` cache (lean on it harder — it's what makes all the above affordable), and *not*
adopting a heavyweight agentic framework for a 700-word daily (a bounded 1-hop loop is the right altitude).
