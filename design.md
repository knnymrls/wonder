# Wonder — Design System

The landing page, the generation animation, and the article reader are the canonical look. **Everything in the app should feel like it belongs next to them.** This doc is the source of truth, distilled from those files. When building any new screen, match this — don't invent a new style.

Source of truth in code:
- Tokens + bespoke CSS: `app/globals.css`
- Landing: `components/landing-*.tsx`, icons in `components/landing-icons.tsx`
- Generation animation: `components/generation-flow.tsx`
- Article reader: `features/articles/article-reader.tsx` + `.wa-*` rules in `globals.css`
- Conversion pill: `components/preview-cta-pill.tsx` (`.wa-pill`)

---

## 0. The three hard rules (never break these)

1. **No shadows. Ever.** Depth comes from solid fills + hairline borders, never `box-shadow`/`drop-shadow`. (The one legacy exception — the old grey `.segmented` — is pre-rebrand and being retired.)
2. **Solid / OKLCH colors only — no opacity-based color fills.** Use the tokens. Text/border opacity (`text-ink/70`, `border-card-line/60`) is fine for tint; don't fake a color with a translucent black.
3. **Borders match the element they surround.** A card on cream uses the warm peach hairline (`card-line`), not a generic grey. The border belongs to its surface.

Plus: **Google Sans everywhere** (there is no second typeface — we do not use Bricolage here). Headings just get more weight + negative tracking.

---

## 1. Color tokens (`app/globals.css` → `@theme` + `:root`)

**Brand palette** (Tailwind utilities are generated: `bg-cream`, `text-ink`, `text-plum`, `border-card-line`, `bg-coral`, …):

| Token | Hex | Use |
|---|---|---|
| `--color-cream` | `#fff7f2` | The page canvas. Everything sits on warm cream. |
| `--color-ink` | `#2d2d2d` | Primary text, dark pills/buttons. |
| `--color-plum` | `#6b5587` | Headings / greetings (the "Ever wonder" hero color). |
| `--color-brand` | `#5f9bff` | Primary blue (active send button, link accents). |
| `--color-brand-soft` | `#a8b6ff` | Lighter blue (gradient stops, icon gradients). |
| `--color-card-line` | `#ffdbc5` | **The peach card hairline.** Borders on cream use this. |
| `--color-coral` | `#ff8a5c` | Warm accent / CTA gradient start. |
| `--color-flame` | `#ff4e50` | CTA gradient end. |
| `--color-fill` | `#f0f0f0` | Neutral control fill (idle send button, image placeholder). |

**Article reader palette** — OKLCH, in `:root` as `--wa-*`. Same cream, plum heads (`--wa-head`), **orange accent** (`--wa-accent` ≈ `oklch(0.70 0.16 52)`), warm borders (`--wa-border`). Use these inside the reader / anything article-flavored.

## 2. Gradients (composed once, in `globals.css`)

- `.bg-hero` — blue → lilac → pink → cream (the landing hero sky).
- `.bg-cta` — coral → flame diagonal (the "Never run out" CTA card).
- `.bg-footer` — cream → blue, deepening downward.
- Generation sky — a blue vertical gradient that rises and fills with clouds (`generation-flow.tsx`).

## 3. Typography

Font: **Google Sans** (`--font-google-sans`). Scale we actually use:

- **Hero headline** — `text-[2.4rem] sm:text-[48px] font-semibold leading-tight text-plum` (plum, the rotating "Ever wonder").
- **Section heading** — `text-[28px] sm:text-[32px] font-medium`, black or plum, usually centered on the landing.
- **Greeting / page title** — `text-[28px] sm:text-[32px] font-semibold tracking-[-0.02em] text-plum`.
- **Card title** — `text-lg`–`text-[22px] font-medium text-ink`.
- **Body / dek** — `text-base leading-relaxed text-ink/70..80`, often `line-clamp-2` on cards.
- **Meta / eyebrow** — `text-[11px]–text-sm`, `text-ink/45..55`; accents in `text-coral` uppercase `tracking-[0.08em]`.

Headings lean on weight (`medium`/`semibold`) + slight negative letter-spacing, not a different font.

## 4. Surfaces & cards

- **Canvas:** `bg-cream`. The whole app shell is cream (`.app-shell`).
- **Card:** `rounded-3xl border border-card-line/60 bg-white p-5`. White on cream, peach hairline, **no shadow**. (The landing "taste" card is the reference — `components/landing-taste.tsx`.)
- **Card cover image:** `aspect-[16/9] w-full overflow-hidden rounded-[20px] bg-fill` with `object-cover`. When there's no photo, fall back to the deterministic dreamy-sky SVG (`features/articles/cover.tsx` → `DeterministicCover`) so no card is ever a blank box.
- **Radii:** cards `rounded-3xl` (24px); images/inner `rounded-[20px]`; pills/buttons `rounded-full`; big feature panels `rounded-[36px]` (the CTA card).
- Grid: `grid grid-cols-1 gap-4 sm:grid-cols-2`, content column `max-w-[684px]`.

## 5. The nav — liquid glass pill (`.lp-nav`)

The one nav style. A floating, centered, `rounded-full` pill: `WonderMark` + "Wonder" wordmark on the left, actions on the right.

- Classes: `.lp-nav` + `fixed`/`sticky top-4 z-50` + `mx-auto w-[calc(100%-2rem)] max-w-[700px]` + `rounded-full py-3 pl-6 pr-4`.
- It's **glass**: faint white tint + `backdrop-blur` + (Chromium) the `#lpLiquidGlass` SVG refraction filter — so mount `<LiquidGlassFilter/>` on any page that uses it.
- `data-scrolled` toggles legibility: white text over a gradient, **ink text + frosted white over light content**. On a cream page, keep it scrolled (`data-scrolled="true"`) so text reads.
- Wordmark: `text-2xl font-semibold tracking-[-1.2px]`, `WonderMark` at `h-6 w-[31px]` (uses `currentColor`).
- Pill actions invert on hover/active: **dark fill + white text** (`bg-ink text-white`); idle is muted ink (`text-ink/60`). Never leave a hovered action as plain black text.

## 6. Buttons, CTAs & motion

- **Primary pill:** `rounded-full bg-ink text-white h-11/12 px-4..6 font-medium`. Or the white-on-gradient `.lp-cta` / `.lp-nav-cta`.
- **Motion is a gentle scale, never a shadow:** `hover:scale-[1.03] active:scale-[0.97]` with a ~150–200ms transition. The send button and chips do this.
- **Send button** (`.lp-send`): grey idle (`bg-fill`, 60% arrow), turns `bg-brand` + white arrow when there's input (`data-active`).
- Everything respects `prefers-reduced-motion` (globals kills transitions/animation under it).

## 7. Search pill & suggestion chips (landing input pattern)

- **Search pill:** `rounded-full bg-white p-4`, a borderless input + the send button. On focus it widens slightly and gains a soft **brand ring** (`box-shadow: 0 0 0 4px brand@20%`) — the only "glow," and it's a ring, not a drop shadow.
- **Suggestion chips** (`.lp-chip`): `rounded-full`, `bg-white/75` → `#fff` on hover, `text-ink/80`, scale up a touch on hover.

## 8. The conversion pill (`.wa-pill`) — reuse it for status CTAs

The persistent dark pill from the preview/onboarding (`components/preview-cta-pill.tsx`): fixed near the bottom, centered, `max-w-[448px]`. A dark warm fill (`oklch(0.3 0.02 55)`), white text on the left, an **orange accent button** (`.wa-pill-btn`, `bg-wa-accent`) on the right that scales on hover. Use this exact component/shape for any persistent in-app nudge (e.g. the trial / subscribe banner) — not a grey strip.

## 9. The article reader (`.wa-*`) — the gold standard for reading

Cream page, `max-w-[720px]` column. Uppercase orange category chips, a big plum title (`.wa-title`, ~2.3rem, weight 800, tight tracking), a muted dek, a 16/9 cover at `rounded-[18px]`. Structured blocks (timeline, comparison table, causal chain, concept map), takeaways, and a "conversation spark" all share **one surface**: `bg-wa-surface border border-wa-border rounded-2xl p-[22px]`, label in uppercase orange. Orange is the accent throughout; borders are warm, never grey; no shadows.

## 10. Voice

Warm, curious, plain. The product noun is **"a wonder"** (the daily article). Copy is short and human — "A new wonder every morning," "Keep this wonder," "Ever wonder…". Avoid jargon and corporate filler.

---

### Quick checklist before shipping a screen
- [ ] On `bg-cream`, white cards, **peach** (`card-line`) hairlines, **no shadow**.
- [ ] Headings plum, Google Sans, weight + negative tracking.
- [ ] Pills `rounded-full`; hover/active = ink fill + white text; motion is scale, not shadow.
- [ ] Covers 16/9 `rounded-[20px]`, deterministic-sky fallback.
- [ ] Reuse `.lp-nav` (nav) and `.wa-pill` (persistent CTA) rather than rebuilding them.
- [ ] Calls the article "a wonder."
