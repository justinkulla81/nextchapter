import { signLink, verifyLink } from '@/lib/email/signed-links'
import { LINK_DAYS } from './apply-confirm'

// Signed, expiring tokens for the "Did you apply?" and "Did you hire?" links (apply-confirm.ts). `<id>.<expiry, base 36 seconds>.<sig>`;
// the signature binds the purpose, the id and the expiry, so neither can be changed. No table: the signature is the proof.

const DAY = 86_400_000

export type TokenPurpose = 'board-sub' | 'board-ask' | 'hire-check'

export function makeToken(purpose: TokenPurpose, id: string, now = new Date(), days = LINK_DAYS): string {
  const exp = Math.floor((now.getTime() + days * DAY) / 1000).toString(36)
  return `${id}.${exp}.${signLink(purpose, id, exp)}`
}

/** The id inside a valid, unexpired token, or null. */
export function readToken(purpose: TokenPurpose, token: string | null | undefined, now = new Date()): string | null {
  if (!token || token.length > 200) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [id, exp, sig] = parts
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id) || !/^[0-9a-z]{1,10}$/.test(exp)) return null
  if (parseInt(exp, 36) * 1000 < now.getTime()) return null
  return verifyLink(sig, purpose, id, exp) ? id : null
}
