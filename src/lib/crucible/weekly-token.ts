import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

// Signed unsubscribe token for the weekly challenge email: "<sessionId>.<sig>".
function key(): string {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CRON_SECRET
  if (!base) throw new Error('No server secret for weekly unsubscribe links')
  return createHmac('sha256', base).update('nen-weekly-unsub-v1').digest('hex')
}

const sign = (sessionId: string) => createHmac('sha256', key()).update(sessionId).digest('base64url').slice(0, 22)

export function weeklyUnsubscribeToken(sessionId: string): string {
  return `${sessionId}.${sign(sessionId)}`
}

export function verifyWeeklyUnsubscribeToken(token: string): string | null {
  const [sessionId, sig] = token.split('.')
  if (!sessionId || !sig) return null
  const expected = sign(sessionId)
  if (sig.length !== expected.length) return null
  return timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? sessionId : null
}

// "I got a job" link in the same email: its own key, so an unsubscribe token can't be replayed as a job report.
function jobKey(): string {
  return createHmac('sha256', key()).update('nen-employed-v1').digest('hex')
}
const signJob = (sessionId: string) => createHmac('sha256', jobKey()).update(sessionId).digest('base64url').slice(0, 22)

export function employedReportToken(sessionId: string): string {
  return `${sessionId}.${signJob(sessionId)}`
}

export function verifyEmployedReportToken(token: string): string | null {
  const [sessionId, sig] = token.split('.')
  if (!sessionId || !sig) return null
  const expected = signJob(sessionId)
  if (sig.length !== expected.length) return null
  return timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? sessionId : null
}
