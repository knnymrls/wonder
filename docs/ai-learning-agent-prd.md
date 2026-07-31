# AI Learning Agent MVP PRD

## Summary

Build a consumer subscription product that gives busy, curious people one personalized short-form learning article every day. Users start from a public landing page, type what they want to learn about, watch a live-feeling generation flow, receive a first personalized article, then sign up to keep getting daily articles through the web app, email, and optional SMS reminders.

The MVP should feel like a mobile app but launch as a mobile-first web app/PWA so payments can run through Stripe and generated articles can be easily shared through URLs.

## Product Promise

Learn one thing you actually care about every day.

Alternative phrasing:

- One daily rabbit hole, personalized to your curiosity.
- Learn something worth talking about in 5 minutes.
- A tiny AI magazine for your brain.

## Target User

Busy, intellectually curious consumers who feel like work, school, or life has made them too narrow. They want to learn outside their main domain but do not want courses, lectures, or productivity homework.

Primary early segment:

- Ages 18-35
- Heavy TikTok/Reels/Shorts users
- Interested in self-improvement, culture, history, AI, psychology, design, startups, science, politics, philosophy, or niche internet rabbit holes
- Wants to feel smarter/more interesting without committing to deep study

Not the initial target:

- Professional upskilling buyers
- Enterprise learning teams
- Students preparing for exams
- Hardcore course learners

## Goals

- Create an immediate aha moment before signup.
- Convert curiosity-driven social traffic into account creation and paid subscription.
- Deliver a daily personalized article cheaply and reliably.
- Prove whether users build a repeat habit around personalized short-form learning.
- Keep MVP scope narrow enough to ship quickly.

## Non-Goals

- Native iOS app in MVP.
- App Store in-app purchases.
- Open-ended chatbot.
- Unlimited custom generations.
- Generated images.
- Social/community features.
- Full course paths.
- Comments, followers, or public profiles.
- Complex knowledge graph UI.

## Core Experience

### Public Landing Page

Purpose: explain the product, trigger the first aha moment, and capture intent.

Key elements:

- Clear headline.
- Short value proposition.
- Prompt input: "What do you want to learn about?"
- Example chips: "colonial history of Kenya", "AI agents", "architecture", "ancient trade routes", "psychology", "film theory".
- CTA: "Generate my first rabbit hole."

### Preview Generation Flow

After the user submits interests, show a live-feeling generation sequence.

Possible animation states:

- Reading your interests...
- Finding a surprising angle...
- Connecting your topics...
- Building your first article...
- Saving this to your learning profile...

The flow should produce one polished article before signup.

Important: the generated article must preserve the original user intent after signup.

### First Article

The free preview article is the conversion moment.

Format:

- Title
- Short hook/subtitle
- 500-900 word article
- Lightweight structured visual if available
- 3 things to remember
- One conversation spark
- Share card
- CTA to sign up

Example user input:

> "colonial history of Kenya, AI agents, architecture"

Possible generated article:

> "How Colonial Railways in Kenya Still Shape the Country's Economy"

### Signup And Conversion

After the first article, ask:

> Want one of these every day?

Signup should:

- Create user account.
- Preserve first article.
- Preserve interests.
- Ask delivery preference.
- Lead to payment or free trial/limited free plan.

Payment:

- Stripe Checkout.
- Suggested price: $4.99/month.
- Consider annual plan: $39/year or $49/year.

### Logged-In Web App

MVP has two tabs:

- Home
- Profile

No separate Browse tab. No chat tab.

## Screens

### 1. Landing

Public page optimized for TikTok/Reels mobile traffic.

Requirements:

- Loads fast on mobile.
- Has one primary input.
- Supports example topic chips.
- Works without account.
- Tracks landing source and prompt submission.

### 2. Preview Generation

Requirements:

- Shows generation progress.
- Handles generation errors gracefully.
- Produces first article.
- Stores anonymous preview session with temporary id.
- Can attach preview session to user account after signup.

### 3. Preview Article

Requirements:

- Shows generated article.
- Has share button/card.
- Has signup CTA.
- Shows "daily version" benefit.
- Optional lightweight feedback: "More like this" / "Less like this".

### 4. Signup / Paywall

Requirements:

- Email signup.
- Optional phone number for SMS reminders.
- Stripe checkout.
- Preserve preview context.
- Clear plan benefits.

Paid benefits:

- Daily personalized article.
- Email article delivery.
- Optional SMS reminders.
- Saved archive.
- Profile tuning.
- Streak/progress.

### 5. Home

Purpose: daily reading home.

Requirements:

- Show today's article.
- Show read/unread state.
- Show streak or days learned.
- Show past articles.
- Empty state for new users.
- Link to article detail.

Example layout:

```txt
Today
Why colonial railways still shape Kenya's economy
5 min read · History + infrastructure

Past Rabbit Holes
How AI agents became middle managers
Why brutalist buildings feel honest
The economics of ancient spice routes
```

### 6. Article Detail

Requirements:

- Clean mobile reading experience.
- Consistent article structure.
- Share button.
- Save/read status.
- Feedback controls:
  - More like this
  - Less like this
  - Too easy
  - Too deep
- No open-ended generation in MVP.

### 7. Profile

Purpose: teach the system what the user wants to learn.

Requirements:

- Edit interests.
- Add/remove topics.
- Set topics to avoid.
- Choose depth:
  - Light
  - Balanced
  - Deep
- Choose curiosity mode:
  - Comfort Zone
  - Adjacent
  - Wild
- Delivery preferences:
  - Email on/off
  - SMS on/off
  - Delivery time
- Manage subscription.

## Daily Article Generation

### Topic Selection

Each day, choose a topic based on the learning profile.

Default topic mix:

- 70% direct interests
- 20% adjacent topics
- 10% wild card

Examples:

- Direct: "How AI agents work"
- Adjacent: "Why bureaucracy and AI agents fail in similar ways"
- Wild: "What medieval guilds can teach us about model marketplaces"

### Article Generation

Generate one article per active paid user per day.

Suggested structure:

- title
- subtitle
- topic tags
- reading time
- body sections
- structured visual data if cheap
- 3 takeaways
- conversation spark
- email subject
- SMS preview

Use structured JSON output from the model so rendering is predictable.

### Delivery

Primary delivery:

- Email with article or strong preview.

Optional delivery:

- SMS reminder linking to article.

Later:

- Push notifications if/when native app exists.

SMS should not contain the full article. It should be a reminder/teaser.

Example SMS:

> Today's rabbit hole is ready: Why colonial railways still shape Kenya's economy. 5 min read: [link]

## Business Model

### Free

- One preview generation.
- First article.
- Share card.
- Signup prompt.

Potential extension:

- 1-3 free daily articles before paywall.

### Paid

Suggested: $4.99/month.

Includes:

- 1 daily personalized article.
- Email delivery.
- Optional SMS reminder.
- Archive.
- Profile tuning.
- Streak/progress.

Avoid marketing "unlimited" until usage data exists.

## Cost Constraints

Target AI + notification cost:

- Under $0.50-$0.75 per paid user/month.

Cost controls:

- No generated images in MVP.
- Use structured visuals/tables/timelines instead of image generation.
- Generate one main article per user per day.
- Use cheaper model for standard article generation.
- Use stronger model only for first article, hard topics, or polish.
- Cache common topic modules.
- Batch daily generation where possible.
- Use SMS only for opted-in users.
- Avoid web/search grounding on every article unless needed.

## Tech Stack

Recommended MVP stack:

- Frontend: Next.js mobile-first PWA.
- Hosting/CDN: Cloudflare using Workers/OpenNext, or Cloudflare Pages if simple enough.
- Backend/data/jobs: Convex.
- Payments: Stripe Checkout + Stripe Billing.
- Auth: Clerk, Supabase Auth, or lightweight email OTP.
- AI: OpenAI.
- Email: Resend.
- SMS: Twilio.
- Analytics: PostHog.

Architecture:

```txt
TikTok/Reels
  -> Landing page / Preview Generator
  -> Convex action + OpenAI generation
  -> Preview article
  -> Signup/Auth
  -> Stripe Checkout
  -> Logged-in web app

Convex scheduled job
  -> select topic
  -> generate article
  -> save article
  -> send email via Resend
  -> send optional SMS via Twilio
```

## Data Model

### User

- id
- email
- phone
- subscriptionStatus
- stripeCustomerId
- createdAt
- timezone

### LearningProfile

- userId
- interests
- avoidTopics
- depthPreference
- curiosityMode
- deliveryTime
- emailEnabled
- smsEnabled
- createdAt
- updatedAt

### Article

- id
- userId
- title
- subtitle
- topic
- tags
- body
- visualType
- visualData
- takeaways
- conversationSpark
- sourcePrompt
- generationModel
- generationCostEstimate
- createdAt
- readAt

### PreviewSession

- id
- anonymousId
- originalPrompt
- selectedInterests
- generatedArticleId
- convertedUserId
- createdAt

### Delivery

- id
- userId
- articleId
- channel
- status
- sentAt
- openedAt
- clickedAt
- error

### Feedback

- id
- userId
- articleId
- rating
- tags
- createdAt

## Analytics

Track:

- landing_viewed
- prompt_started
- prompt_submitted
- preview_generation_started
- preview_generation_completed
- preview_generation_failed
- preview_article_viewed
- signup_started
- signup_completed
- paywall_viewed
- checkout_started
- subscription_started
- daily_article_generated
- email_sent
- email_clicked
- sms_sent
- sms_clicked
- article_opened
- article_completed
- feedback_submitted
- profile_updated
- subscription_cancelled

Core funnel:

```txt
Landing view
-> Prompt submit
-> Preview generated
-> Preview article read
-> Signup
-> Checkout
-> Paid
-> Day 2 open
-> Day 7 retained
```

## Success Metrics

Activation:

- 40%+ of landing visitors submit a prompt.
- 70%+ of prompt submitters view generated preview.
- 20%+ of preview viewers start signup.

Monetization:

- 3-8% of preview viewers convert to paid or trial.
- Annual plan uptake tested but not required.

Retention:

- 40%+ day-2 article open among paid users.
- 25%+ day-7 active among paid users.
- 15%+ week-4 retained as early target.

Engagement:

- 50%+ of paid users open at least 3 articles in first week.
- 20%+ submit profile feedback in first week.

Cost:

- Average generation + notification cost below $0.75/user/month.
- Preview generation cost per paid conversion tracked explicitly.

## Open Questions

- Do users get 1 free preview only, or 3 free daily articles?
- Is the first article generated with the highest-quality model for stronger conversion?
- Should email contain the full article or a preview that drives web app opens?
- Should SMS be available on free plan or paid only?
- Should the daily article be generated overnight or when the user first opens?
- Which auth path is fastest without hurting conversion?
- What is the exact paywall timing: after preview, after signup, or after several days?

## MVP Milestones

### Milestone 1: Preview Funnel

- Landing page.
- Prompt input.
- Preview generation.
- Preview article rendering.
- Anonymous session persistence.

### Milestone 2: Account And Profile

- Signup/login.
- Attach preview context to user.
- Profile setup/editing.
- Home tab.
- Article archive.

### Milestone 3: Daily Delivery

- Scheduled topic selection.
- Daily article generation.
- Resend email delivery.
- Optional Twilio SMS.
- Delivery tracking.

### Milestone 4: Monetization

- Stripe Checkout.
- Subscription status.
- Paid access gating.
- Customer portal.
- Paywall analytics.

### Milestone 5: Quality And Retention

- Feedback controls.
- Topic tuning.
- Streak/progress.
- Share cards.
- Cost tracking.

## Biggest Risks

- First article feels generic.
- Users like the preview but do not build a daily habit.
- $4.99/month feels too high for curiosity content.
- SMS becomes annoying or too expensive.
- AI generation costs creep upward.
- Product becomes "ChatGPT with email" instead of a distinct learning ritual.
- Web/PWA feels less magical than native app.

## Recommended MVP Bet

Launch a mobile-first web/PWA product with one magical free preview generation, Stripe-paid daily personalized articles, email delivery, optional SMS reminders, and a simple Home/Profile app structure.

Native iOS should wait until the paid habit is proven or until the team intentionally accepts Apple payment constraints.
