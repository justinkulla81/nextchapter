// "Know someone who'd move back?" share links (2026-12-24). A member of a regional organization, or someone who signed up on its
// board, sends a friend a link that carries their referral tag (an HMAC of their email, ./referral.ts). The link opens
// /jobs/region/<slug>/share, which keeps the tag in a 30-day cookie and sends the friend on to the board or the job. When the friend
// signs up on the board, the tag goes on their sign-up (HomepageLead.referredBy): the grant report counts it under "Referrals" and the
// sharer sees "N friends joined" (a count, never names). Nothing is sent for anyone: the person shares the link themselves.
// Pure and client-safe.

import { regionBoardPath } from './regions'

const SITE = 'https://launchyournextchapter.com'

/** A referral tag's shape: 12 url-safe characters. */
export const isRefTag = (v: string | null | undefined): v is string => !!v && /^[A-Za-z0-9_-]{12}$/.test(v)

/** A job id's shape (cuid-like), for the share link's `job`. */
export const isShareJobId = (v: string | null | undefined): v is string => !!v && /^[a-z0-9]{8,40}$/i.test(v)

/** "Greater Louisville" → "Louisville": the place as people say it. */
export const regionShortName = (name: string) => name.replace(/^Greater\s+/i, '').trim()

/** The link the person sends: the region's share route with their tag (when known) and the job (on a job page). */
export function shareUrl(regionSlug: string, tag: string | null, jobId?: string | null): string {
  const q = new URLSearchParams()
  if (isRefTag(tag)) q.set('ref', tag)
  if (isShareJobId(jobId)) q.set('job', jobId)
  const s = q.toString()
  return `${SITE}${regionBoardPath(regionSlug)}/share${s ? `?${s}` : ''}`
}

export const shareHeading = (regionName: string) => `Know someone who’d move back to ${regionShortName(regionName)}?`

/** The send-it-yourself links: an email they write, a LinkedIn post, a text message. */
export function shareLinks(url: string, regionName: string, job?: { title: string; company: string } | null) {
  const place = regionShortName(regionName)
  const subject = job ? `${job.title} at ${job.company} in ${place}` : `Jobs in ${place}`
  const body = job ? `Thought of you for this job in ${place}: ${url}` : `If you’ve thought about moving back to ${place}, here are the open jobs: ${url}`
  return {
    email: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
    text: `sms:?&body=${encodeURIComponent(body)}`,
  }
}

/** Where a share link sends the friend: the job (marked as reached from the board) or the board. */
export function shareTarget(regionSlug: string, jobId: string | null | undefined): string {
  return isShareJobId(jobId) ? `/jobs/${jobId}?board=${encodeURIComponent(regionSlug)}` : regionBoardPath(regionSlug)
}

export const REF_COOKIE = 'nc_region_ref'
export const REF_COOKIE_DAYS = 30

/** The cookie's value: the region and the tag. */
export const refCookieValue = (regionSlug: string, tag: string) => `${regionSlug}|${tag}`

/** The tag a cookie holds for this region, or null. */
export function refFromCookie(value: string | null | undefined, regionSlug: string): string | null {
  if (!value) return null
  const [r, tag] = value.split('|')
  return r === regionSlug && isRefTag(tag) ? tag : null
}
