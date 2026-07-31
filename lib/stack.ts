export const stack = [
  { layer: 'Frontend', tool: 'Next.js App Router PWA' },
  { layer: 'Hosting/CDN', tool: 'Cloudflare Workers via OpenNext' },
  { layer: 'Backend/Data/Jobs', tool: 'Convex' },
  { layer: 'Payments', tool: 'Stripe Checkout + Billing' },
  { layer: 'Auth', tool: 'Clerk placeholder' },
  { layer: 'AI', tool: 'OpenAI SDK placeholder' },
  { layer: 'Email', tool: 'Resend' },
  { layer: 'SMS', tool: 'Twilio' },
  { layer: 'Analytics', tool: 'PostHog' },
] as const
