import '@clerk/nextjs'
import { ConvexReactClient } from 'convex/react'
import OpenAI from 'openai'
import posthog from 'posthog-js'
import { Resend } from 'resend'
import Stripe from 'stripe'
import Twilio from 'twilio'

export const servicePackages = {
  Clerk: '@clerk/nextjs',
  Convex: ConvexReactClient.name,
  OpenAI: OpenAI.name,
  PostHog: typeof posthog,
  Resend: Resend.name,
  Stripe: Stripe.name,
  Twilio: typeof Twilio,
} as const
