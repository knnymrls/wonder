# Internal Actions Plan

Future internal actions live here after Convex setup.

Planned execution boundaries:

- `selectDailyTopic`: choose direct/adjacent/wild topic for a user.
- `generateArticle`: call OpenAI and return structured article JSON.
- `sendEmail`: call Resend after an article is stored.
- `sendSms`: call Twilio for opted-in reminders.
- `syncStripe`: process Stripe subscription state from webhooks.

These should be internal-only. Client-facing routes should call Convex queries/mutations that perform authorization and delegate trusted side effects to internal actions.
