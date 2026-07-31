import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import {
  curiosityMode,
  depthPreference,
  feedbackRating,
  feedbackReaction,
  feedbackReason,
} from './validators'

/**
 * Wonder data model.
 *
 * Ownership seam: the app/data layer (this file, read queries, and the
 * non-generation mutations) is maintained alongside the UI. The generation
 * agent writes `articles` (and owns the generation-internal `topicResearch`
 * cache) via internal mutations. The `articles` document shape mirrors the
 * `GeneratedArticle` render model in `features/articles/types.ts` so generated
 * output renders without translation.
 */

/* ---- Enums shared with function validators live in ./validators ---- */

const imageCategory = v.union(
  v.literal('history'),
  v.literal('science'),
  v.literal('culture'),
  v.literal('ai'),
  v.literal('psychology'),
  v.literal('design'),
)

/* ---- Structured visual: one validated shape per renderer (mirrors ArticleVisual) ---- */

const articleVisual = v.union(
  v.object({
    type: v.literal('timeline'),
    caption: v.optional(v.string()),
    data: v.object({
      events: v.array(
        v.object({
          date: v.string(),
          label: v.string(),
          detail: v.optional(v.string()),
        }),
      ),
    }),
  }),
  v.object({
    type: v.literal('comparison_table'),
    caption: v.optional(v.string()),
    data: v.object({
      columns: v.array(v.string()),
      rows: v.array(
        v.object({ label: v.string(), cells: v.array(v.string()) }),
      ),
    }),
  }),
  v.object({
    type: v.literal('causal_chain'),
    caption: v.optional(v.string()),
    data: v.object({
      steps: v.array(v.object({ cause: v.string(), effect: v.string() })),
    }),
  }),
  v.object({
    type: v.literal('concept_map'),
    caption: v.optional(v.string()),
    data: v.object({
      nodes: v.array(v.object({ id: v.string(), label: v.string() })),
      edges: v.array(
        v.object({
          from: v.string(),
          to: v.string(),
          relation: v.string(),
        }),
      ),
    }),
  }),
)

const articleCover = v.object({
  imageUrl: v.optional(v.string()),
  alt: v.optional(v.string()),
  attribution: v.optional(
    v.object({ text: v.string(), href: v.optional(v.string()) }),
  ),
  imageCategory: v.optional(imageCategory),
})

export default defineSchema({
  users: defineTable({
    // Clerk identity.tokenIdentifier — the canonical stable identity key.
    tokenIdentifier: v.string(),
    // Optional: phone-only Clerk accounts may have no email.
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    timezone: v.optional(v.string()),
  }).index('by_tokenIdentifier', ['tokenIdentifier']),

  learningProfiles: defineTable({
    userId: v.id('users'),
    interests: v.array(v.string()),
    avoidTopics: v.array(v.string()),
    depthPreference,
    curiosityMode,
    deliveryTime: v.string(), // local "HH:mm"
    emailEnabled: v.boolean(),
    smsEnabled: v.boolean(),
    // Optional (added after launch) — treat absent as off. Push also requires a
    // stored subscription (pushSubscriptions); the toggle just records intent.
    pushEnabled: v.optional(v.boolean()),
    // Next UTC instant the user's local deliveryTime occurs — the delivery cron's
    // per-user wake key, so it reads only due profiles via the index instead of
    // scanning every user each minute. Optional until backfilled (see
    // dailyCron.backfillNextDeliveryAt); set on profile create + deliveryTime change.
    nextDeliveryAt: v.optional(v.number()),
  })
    .index('by_userId', ['userId'])
    .index('by_nextDeliveryAt', ['nextDeliveryAt']),

  // Web Push (PushSubscription) endpoints. One user can have several (per
  // device/browser). Keyed by endpoint so re-subscribes upsert and dead ones
  // (410/404 from the push service) can be pruned.
  pushSubscriptions: defineTable({
    userId: v.id('users'),
    endpoint: v.string(),
    p256dh: v.string(), // client public key (base64url)
    auth: v.string(), // client auth secret (base64url)
    createdAt: v.number(),
  })
    .index('by_userId', ['userId'])
    .index('by_endpoint', ['endpoint']),

  previewSessions: defineTable({
    anonymousId: v.string(),
    originalPrompt: v.string(),
    selectedInterests: v.array(v.string()),
    generatedArticleId: v.optional(v.id('articles')),
    convertedUserId: v.optional(v.id('users')),
  })
    .index('by_anonymousId', ['anonymousId'])
    .index('by_convertedUserId', ['convertedUserId']),

  articles: defineTable({
    // Owner — absent for anonymous preview articles.
    userId: v.optional(v.id('users')),
    source: v.union(v.literal('preview'), v.literal('daily'), v.literal('deep_dive')),
    // Set when source === 'deep_dive' — the article this rabbit hole came from.
    parentArticleId: v.optional(v.id('articles')),

    // Render model (mirrors features/articles/types.ts → GeneratedArticle).
    title: v.string(),
    subtitle: v.string(),
    angle: v.optional(v.string()),
    topic: v.string(),
    tags: v.array(v.string()),
    readingTimeMinutes: v.number(),
    cover: v.optional(articleCover),
    sections: v.array(
      v.object({ heading: v.optional(v.string()), body: v.string() }),
    ),
    visual: v.optional(articleVisual),
    // Earned inline images resolved from the body's {{img:…}} tokens. Bodies
    // carry {{media:K}} markers indexing this array (see lib/ai/inline-media).
    media: v.optional(
      v.array(
        v.object({
          imageUrl: v.string(),
          alt: v.string(),
          attribution: v.optional(
            v.object({ text: v.string(), href: v.optional(v.string()) }),
          ),
          caption: v.optional(v.string()),
          width: v.optional(v.number()),
          height: v.optional(v.number()),
        }),
      ),
    ),
    // Key terms with Wikipedia-style hover/tap previews (see lib/ai/glossary).
    glossary: v.optional(
      v.array(
        v.object({
          term: v.string(),
          title: v.string(),
          extract: v.string(),
          thumbnail: v.optional(v.string()),
          url: v.string(),
        }),
      ),
    ),
    // Inline emphasis blocks — a striking stat or a pull-quote (see lib/ai/callouts).
    callouts: v.optional(
      v.array(
        v.union(
          v.object({ type: v.literal('stat'), text: v.string(), label: v.optional(v.string()) }),
          v.object({ type: v.literal('quote'), text: v.string() }),
        ),
      ),
    ),
    takeaways: v.array(v.string()),
    conversationSpark: v.string(),
    threads: v.optional(
      v.array(v.object({ label: v.string(), seedPrompt: v.string() })),
    ),

    // Explicit creation timestamp (the generation pipeline sets this; lets us
    // order/backdate independent of the system _creationTime).
    createdAt: v.number(),

    // Read state.
    readAt: v.optional(v.number()),

    // Generation metadata (written by the generation agent; see architecture doc §8/§10).
    generationModel: v.optional(v.string()),
    generationCostEstimate: v.optional(v.number()),
    deliveredTier: v.optional(v.string()),
    promptVersion: v.optional(v.string()),
    sourceDetail: v.optional(v.string()),
    factSensitive: v.optional(v.boolean()),
    contested: v.optional(v.boolean()),
    // True when the article passed the Chain-of-Verification fact-check (daily +
    // deep-dive paths). Surfaced as the reader's "Fact-checked" byline marker.
    verified: v.optional(v.boolean()),
    // Topic-mix slot this article filled — lets the daily ledger reconstruct the
    // direct/adjacent/wild balance from history (architecture doc §6).
    slot: v.optional(v.union(v.literal('direct'), v.literal('adjacent'), v.literal('wild'))),
    // In-house dedup vector (text-embedding-3-small). Plain array, no vector DB.
    embedding: v.optional(v.array(v.float64())),
  })
    // Covers user-scoped reads (prefix) and newest-first ordering.
    .index('by_userId_and_createdAt', ['userId', 'createdAt'])
    .index('by_userId_and_readAt', ['userId', 'readAt'])
    // Scoped count of one source per user/time-window (e.g. deep-dive quota).
    .index('by_userId_and_source_and_createdAt', ['userId', 'source', 'createdAt']),

  deliveries: defineTable({
    userId: v.id('users'),
    articleId: v.id('articles'),
    channel: v.union(v.literal('email'), v.literal('sms'), v.literal('push')),
    status: v.union(
      v.literal('pending'),
      v.literal('sent'),
      v.literal('delivered'),
      v.literal('opened'),
      v.literal('clicked'),
      v.literal('failed'),
    ),
    sentAt: v.optional(v.number()),
    openedAt: v.optional(v.number()),
    clickedAt: v.optional(v.number()),
    error: v.optional(v.string()),
  })
    .index('by_userId', ['userId'])
    .index('by_articleId', ['articleId'])
    .index('by_userId_and_articleId_and_channel', ['userId', 'articleId', 'channel']),

  // One row per (user, UTC day) the daily cron has claimed. The unique (userId,
  // dateKey) claim is the atomic guard against concurrent/retry double-generation
  // and the per-user once-per-day limit.
  dailyRuns: defineTable({
    userId: v.id('users'),
    dateKey: v.string(), // YYYY-MM-DD (UTC)
    createdAt: v.number(),
  }).index('by_userId_and_dateKey', ['userId', 'dateKey']),

  feedback: defineTable({
    userId: v.id('users'),
    articleId: v.id('articles'),
    rating: v.optional(feedbackRating), // legacy single-axis (pre reaction+reason)
    reaction: v.optional(feedbackReaction),
    reason: v.optional(feedbackReason),
  })
    .index('by_userId_and_articleId', ['userId', 'articleId'])
    .index('by_articleId', ['articleId']),

  subscriptions: defineTable({
    userId: v.id('users'),
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    status: v.union(
      v.literal('trialing'),
      v.literal('active'),
      v.literal('past_due'),
      v.literal('canceled'),
      v.literal('incomplete'),
    ),
    plan: v.optional(v.union(v.literal('monthly'), v.literal('annual'))),
    // No-card trial end (set at signup); the day-7 paywall trigger.
    trialEndsAt: v.optional(v.number()),
    currentPeriodEnd: v.optional(v.number()),
    // event.created (ms) of the last applied Stripe event — drops replayed /
    // out-of-order webhooks so a stale event can't re-activate a canceled sub.
    stripeEventAt: v.optional(v.number()),
    // "days left" values we've already emailed a trial-ending reminder for (e.g.
    // [2, 1]) — idempotency for the reminder cron so each milestone sends once.
    trialReminderDaysSent: v.optional(v.array(v.number())),
  })
    .index('by_userId', ['userId'])
    .index('by_stripeCustomerId', ['stripeCustomerId'])
    // Find trialing subs ending within the reminder window.
    .index('by_status_and_trialEndsAt', ['status', 'trialEndsAt']),

  /**
   * Generation-internal: shared grounding/research cache keyed by (topicKey, day),
   * per architecture doc §5/§7. Owned by the generation agent — `payload` shape is
   * intentionally loose here so they can refine it without a schema fight.
   */
  topicResearch: defineTable({
    topicKey: v.string(),
    day: v.string(), // "YYYY-MM-DD"
    payload: v.any(),
  }).index('by_topicKey_and_day', ['topicKey', 'day']),
})
