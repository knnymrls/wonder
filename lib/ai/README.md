# Learning Generation Architecture

This folder defines the app-side contracts for Wonder's learning-generation system. It should not call model providers directly from React components.

## Intended Flow

1. Public preview or daily cron builds an `ArticleGenerationInput`.
2. Convex selects or persists the topic.
3. A Convex internal action calls the model provider.
4. The model returns structured JSON matching `ArticleGenerationOutput`.
5. Convex validates, stores, and delivers the article.
6. Feedback updates the learning profile for the next selection cycle.

## Boundary

- `lib/ai/`: shared contracts, prompt/version metadata, and pure helpers.
- `convex/internal/`: trusted execution for OpenAI, Resend, Twilio, and Stripe side effects.
- `features/*`: UI-facing product types and components.

No live OpenAI calls are implemented yet.
