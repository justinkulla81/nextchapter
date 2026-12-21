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
