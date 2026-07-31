import { httpRouter } from 'convex/server'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import { captureServerException } from './model/analytics'

const http = httpRouter()

// Stripe webhook. Reads the raw body + signature and hands off to the "use node"
// action (which has the SDK + Node crypto) to verify and apply the event.
http.route({
  path: '/stripe/webhook',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const signature = request.headers.get('stripe-signature')
    if (!signature) return new Response('Missing signature', { status: 400 })
    const payload = await request.text()
    try {
      await ctx.runAction(internal.stripe.processWebhookEvent, { payload, signature })
    } catch (err) {
      // Surface webhook failures (bad signature, unhandled event, downstream
      // throw) in Error Tracking — a silently-failing payment webhook is exactly
      // the kind of thing that otherwise only shows up as a billing complaint.
      await captureServerException(err, { context: { source: 'stripe_webhook' } })
      return new Response(err instanceof Error ? err.message : 'Webhook error', {
        status: 400,
      })
    }
    return new Response(null, { status: 200 })
  }),
})

export default http
