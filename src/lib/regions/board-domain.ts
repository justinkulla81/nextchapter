// An organization's job board on its own web address (jobs.liveinlou.com), pure: which hostnames are allowed, what the setting holds,
// the DNS record the organization adds, which requests the proxy treats as a board host, and whether our credit shows.
//
// The setting lives in Institution.enabledFeatures.boardDomain. The organization's admin enters the hostname (Admin › Branding); a
// NextChapter admin adds it to the Vercel project (src/lib/regions/board-domain-vercel.ts, /support/admin/institutions); the status
// moves from requested to pending DNS to verified. src/test/board-domain.test.ts covers these rules.

export type BoardDomainStatus = 'requested' | 'pending_dns' | 'verified' | 'error'

export interface BoardDomain {
  host: string
  status: BoardDomainStatus
  requestedAt: string
  /** When NextChapter added it to the Vercel project. */
  addedAt?: string | null
  checkedAt?: string | null
  verifiedAt?: string | null
  /** The CNAME target Vercel recommends for this host, when it named one. */
  cnameTarget?: string | null
  /** A TXT record Vercel asks for when the domain is in use on another Vercel account. */
  txt?: { name: string; value: string } | null
  /** The last problem, in plain words. */
  error?: string | null
}

/** Vercel's general CNAME target for a subdomain; the project-specific one Vercel returns wins when known. */
export const DEFAULT_CNAME_TARGET = 'cname.vercel-dns.com'

/**
 * Hosts that are ours, so never an organization's board: the main site and its subdomains, Vercel's own addresses, local development,
 * and the other site this project serves. A new domain added to the Vercel project for anything but a board must be listed here, or the
 * proxy will treat it as a board host (and show "not connected").
 */
const OUR_HOSTS = /^(?:(?:[a-z0-9-]+\.)*launchyournextchapter\.com|(?:www\.)?(?:noexperienceneeded\.ai|launchmynextchapter\.com)|[a-z0-9-]+\.vercel\.app|localhost|\d{1,3}(?:\.\d{1,3}){3}|\[::1\])$/

/** The host without its port, lowercased. */
export const bareHost = (host: string | null | undefined) => (host ?? '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')

/** True for a request host the proxy should serve as an organization's board. */
export function isBoardHost(host: string | null | undefined): boolean {
  const h = bareHost(host)
  return !!h && h.includes('.') && !OUR_HOSTS.test(h)
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/

/**
 * The hostname an admin typed, made safe: no scheme, path or port; a subdomain of the organization's own domain (jobs.liveinlou.com),
 * since a bare domain (liveinlou.com) would move their whole site. Returns the host or a plain-words problem.
 */
export function cleanBoardHost(raw: string): { host: string } | { error: string } {
  let v = raw.trim().toLowerCase()
  v = v.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '')
  if (!v) return { error: 'Enter the address, for example jobs.yourdomain.com.' }
  const labels = v.split('.')
  if (labels.length < 3 || !labels.every((l) => LABEL.test(l)) || !/^[a-z]{2,}$/.test(labels[labels.length - 1])) {
    return { error: 'Use a subdomain of your own website, for example jobs.yourdomain.com (not the bare domain, which would move your whole site).' }
  }
  if (!isBoardHost(v)) return { error: 'That address belongs to NextChapter or Vercel. Use a subdomain of your own website.' }
  if (v.length > 253) return { error: 'That address is too long.' }
  return { host: v }
}

/** The board-domain setting from an institution's enabledFeatures, or null when none (or it is malformed). */
export function readBoardDomain(enabledFeatures: unknown): BoardDomain | null {
  const f = (enabledFeatures && typeof enabledFeatures === 'object' ? enabledFeatures : {}) as Record<string, unknown>
  const d = f.boardDomain as Partial<BoardDomain> | undefined
  if (!d || typeof d !== 'object' || typeof d.host !== 'string') return null
  const status: BoardDomainStatus = d.status === 'pending_dns' || d.status === 'verified' || d.status === 'error' ? d.status : 'requested'
  return { ...d, host: d.host, status, requestedAt: typeof d.requestedAt === 'string' ? d.requestedAt : new Date(0).toISOString() } as BoardDomain
}

/** The DNS record the organization adds at its DNS provider. */
export function dnsRecordFor(d: Pick<BoardDomain, 'host' | 'cnameTarget'>): { type: 'CNAME'; name: string; value: string } {
  const sub = d.host.split('.').slice(0, -2).join('.')
  return { type: 'CNAME', name: sub || d.host, value: d.cnameTarget || DEFAULT_CNAME_TARGET }
}

export const STATUS_LABEL: Record<BoardDomainStatus, string> = {
  requested: 'Waiting for NextChapter to connect it',
  pending_dns: 'Waiting for your DNS record',
  verified: 'Live',
  error: 'Needs attention',
}

/** Our "Powered by NextChapter" credit: shown on the free plan, removed on the paid plan. */
export const showCredit = (plan: string | null | undefined) => plan === 'FREE'

/** An accent color the board can put white text on (WCAG AA 4.5:1), else null so the board keeps its own navy. */
export function readableAccent(hex: string | null | undefined): string | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null
  const ch = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5)
  return 1.05 / (lum + 0.05) >= 4.5 ? hex : null
}
