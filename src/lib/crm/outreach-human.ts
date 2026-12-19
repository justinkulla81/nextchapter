import { botClickReason, botOpenReason, type ClickFacts } from '@/lib/mailing/click-human'

/** The client address from the proxy chain (the first x-forwarded-for entry), or x-real-ip. */
export function requestIp(h: Headers): string | null {
  const forwarded = h.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim() || null
  return h.get('x-real-ip')
}

/**
 * Whether a click on a tracked CRM outreach link (lead emails, nurture, the owner's one-to-one CRM emails) was a person's. Same rules
 * as the mailing tool (src/lib/mailing/click-human.ts): cloud and private addresses, bot browsers, stale browsers, and a click within
 * two minutes of the send are scanners. Before 2026-12-19 every request counted, so the CRM click counts included mail scanners.
 */
export function isHumanOutreachClick(facts: ClickFacts): boolean {
  return botClickReason(facts, new Set()) === null
}

/** Same for the open pixel (Apple Mail Privacy Protection and scanners are not opens; Gmail's image proxy is). */
export function isHumanOutreachOpen(facts: ClickFacts): boolean {
  return botOpenReason(facts, new Set()) === null
}

/** The lead email's variant and step from the CRM activity's sourceRef (`lifecycle:<step>:<email>`, `nurture:<step>:<email>`). */
export function outreachKind(sourceRef: string | null): { family: string; step: string | null } {
  if (!sourceRef) return { family: 'crm_outreach', step: null }
  const [family, step] = sourceRef.split(':')
  if (family === 'lifecycle' || family === 'nurture') return { family: `lead_${family}`, step: step ?? null }
  return { family: 'crm_outreach', step: null }
}

/** What kind of link was clicked, from its destination: a job, the account button, a report, or anything else. */
export function linkKind(url: string): 'job' | 'account' | 'report' | 'journey' | 'other' {
  if (/\/api\/lead-job\/|\/jobs\/[a-z0-9]{10,}/i.test(url)) return 'job'
  if (/\/onboarding\/account-ready|\/api\/lead-profile\/|account-ready/i.test(url)) return 'account'
  if (/\/api\/lead-report\/|\/reports\//i.test(url)) return 'report'
  if (/\/api\/lead-journey\//i.test(url)) return 'journey'
  return 'other'
}
