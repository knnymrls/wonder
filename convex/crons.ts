import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

const crons = cronJobs()

// Generate + email each user's daily article at THEIR exact local delivery time.
// Runs every minute ('* * * * *'); each run, the batch reads ONLY the profiles
// due now via the `by_nextDeliveryAt` index (not a full user scan), pre-generates,
// and schedules the email for the exact delivery instant (see
// dailyCron.runDailyBatch). Project guidelines require crons.cron (not the
// crons.daily helper).
crons.cron('daily article generation', '* * * * *', internal.dailyCron.runDailyBatch, {})

// Nudge trialing users before the paywall (2 days + 1 day left). Daytime US
// (17:00 UTC ≈ 1pm ET / 10am PT) for better open rates than the overnight batch.
crons.cron('trial ending reminders', '0 17 * * *', internal.trialReminders.sendTrialReminders, {})

export default crons
