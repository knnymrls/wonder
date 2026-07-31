import { defineApp } from 'convex/server'
import rateLimiter from '@convex-dev/rate-limiter/convex.config.js'

// Components installed into this deployment. The rate limiter stores its own
// counters (no app schema table), so it composes cleanly with the app-owned
// schema. See convex/rateLimits.ts for the named limits.
const app = defineApp()
app.use(rateLimiter)

export default app
