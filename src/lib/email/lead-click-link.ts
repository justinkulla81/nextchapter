import 'server-only'
import { createHmac, timingSafeEqual } from 'crypto'
import { makeUnsubscribeToken, readUnsubscribeToken } from '@/lib/mailing/unsubscribe-token'
import { withEmailUtm } from '@/lib/email/utm'

// Click tracking for emails to people with no account (alert digests, the weekly newsletter, the journey plan, alert
// confirmations). Stateless: the link carries who it was sent to (the signed address token the unsubscribe and prefill links
// already use, never the bare address), which email and which link, and the destination, all signed. No row per link, no
// read on click. /api/e/lead verifies it, fires `email_link_clicked` and redirects; a link that fails the check goes home,
// so the endpoint is not an open redirect.

/** Which email a link sits in. The `email_kind` on `email_link_clicked` and on the matching sent event. */
export type LeadEmailKind = 'job_alert_digest' | 'layoff_alert_digest' | 'deadline_reminder' | 'newsletter_weekly' | 'journey_plan' | 'alert_confirmation'
/** What the link is. Unsubscribe links are never wrapped. */
export type LeadLinkKind = 'job' | 'notice' | 'cta' | 'article' | 'page' | 'confirm' | 'school'

const EMAIL_KINDS = new Set<string>(['job_alert_digest', 'layoff_alert_digest', 'deadline_reminder', 'newsletter_weekly', 'journey_plan', 'alert_confirmation'])
const LINK_KINDS = new Set<string>(['job', 'notice', 'cta', 'article', 'page', 'confirm', 'school'])
const ID = /^[A-Za-z0-9_-]{1,60}$/

/** The email a HomepageLead kind's daily digest is, for events fired in the token routes the digests link to. */
export function digestKindForLead(kind: string): LeadEmailKind | null {
  if (kind === 'job_alert') return 'job_alert_digest'
  if (kind === 'layoff_alert') return 'layoff_alert_digest'
  if (kind === 'deadline_reminders') return 'deadline_reminder'
  return null
}

export interface LeadClick {
  email: string
  emailKind: LeadEmailKind
  linkKind: LeadLinkKind
  jobId?: string | null
  leadKind?: string | null
}

function key(): string | null {
  const secret = process.env.CRON_SECRET
  return secret ? createHmac('sha256', secret).update('lead-email-click-v1').digest('hex') : null
}

function sign(k: string, recipient: string, c: Omit<LeadClick, 'email'>, url: string): string {
  return createHmac('sha256', k).update([recipient, c.emailKind, c.linkKind, c.jobId ?? '', c.leadKind ?? '', url].join('\n')).digest('base64url')
}

/**
 * The tracked link for `url`. The destination gets its UTM tags (utm_campaign = the email kind; `utmContent` added when it was
 * tagged) before it is signed, so the landing is counted as Email. Without a signing secret it returns the tagged URL itself,
 * so a send is never blocked.
 */
export function buildLeadClickUrl(appUrl: string, click: LeadClick, url: string, utmContent?: string): string {
  let dest = withEmailUtm(url, click.emailKind, [hostOf(appUrl)].filter(Boolean) as string[])
  if (utmContent && dest !== url) dest = `${dest}&utm_content=${encodeURIComponent(utmContent)}`
  const k = key()
  if (!k) return dest
  let recipient: string
  try {
    recipient = makeUnsubscribeToken(click.email, null)
  } catch {
    return dest
  }
  const c = { emailKind: click.emailKind, linkKind: click.linkKind, jobId: click.jobId && ID.test(click.jobId) ? click.jobId : null, leadKind: click.leadKind && ID.test(click.leadKind) ? click.leadKind : null }
  const q = new URLSearchParams({ r: recipient, e: c.emailKind, l: c.linkKind })
  if (c.jobId) q.set('j', c.jobId)
  if (c.leadKind) q.set('lk', c.leadKind)
  q.set('u', Buffer.from(dest, 'utf8').toString('base64url'))
  q.set('t', sign(k, recipient, c, dest))
  return `${appUrl}/api/e/lead?${q.toString()}`
}

/** A bound link builder for one recipient of one email, for templates that take a `link` function. */
export function leadLinker(appUrl: string, email: string, emailKind: LeadEmailKind, leadKind?: string | null) {
  return (url: string, linkKind: LeadLinkKind, opts: { jobId?: string | null; utmContent?: string } = {}) =>
    buildLeadClickUrl(appUrl, { email, emailKind, linkKind, jobId: opts.jobId, leadKind }, url, opts.utmContent)
}

export function readLeadClickUrl(params: URLSearchParams): (LeadClick & { url: string }) | null {
  const recipient = params.get('r')
  const emailKind = params.get('e')
  const linkKind = params.get('l')
  const u = params.get('u')
  const t = params.get('t')
  const k = key()
  if (!recipient || !emailKind || !linkKind || !u || !t || !k) return null
  if (!EMAIL_KINDS.has(emailKind) || !LINK_KINDS.has(linkKind)) return null
  const jobId = params.get('j')
  const leadKind = params.get('lk')
  let url: string
  try {
    url = Buffer.from(u, 'base64url').toString('utf8')
  } catch {
    return null
  }
  const c = { emailKind: emailKind as LeadEmailKind, linkKind: linkKind as LeadLinkKind, jobId, leadKind }
  const expected = Buffer.from(sign(k, recipient, c, url))
  const given = Buffer.from(t)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  if (!/^https?:\/\//i.test(url)) return null
  let email: string | null = null
  try {
    email = readUnsubscribeToken(recipient)?.email ?? null
  } catch {
    return null
  }
  if (!email) return null
  return { email, ...c, url }
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}
