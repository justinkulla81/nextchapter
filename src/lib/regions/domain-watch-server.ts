import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { captureServerEvent } from '@/lib/posthog/server'
import { uncoveredDomains } from './domain-watch'

// The weekly project-domain-watch (bundle-sunday): reads the Vercel project's domains through the Vercel API and emails the owner
// when one is not covered by OUR_HOSTS and is not an organization's board address (rules in domain-watch.ts). The token is read from
// the environment and sent only in the Authorization header; it is never logged, returned or written anywhere.
// Cost per run (weekly): one to three Vercel API calls; one database read of the few institutions with a board address (~7 narrow
// rows); an email only when something is wrong. Safe to repeat: a second run the same week sends the same email at most again.

const ADMIN_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const SUPPORT = 'support@launchyournextchapter.com'
const API = 'https://api.vercel.com'

/** Every domain name on the Vercel project, following Vercel's pages (at most 5 pages of 100). */
async function projectDomainNames(): Promise<{ ok: true; names: string[] } | { ok: false; error: string; notSetUp?: true }> {
  const token = process.env.VERCEL_TOKEN
  const projectId = process.env.VERCEL_PROJECT_ID
  const teamId = process.env.VERCEL_ORG_ID
  if (!token || !projectId) return { ok: false, notSetUp: true, error: 'VERCEL_TOKEN or VERCEL_PROJECT_ID is not set on this deployment.' }
  const names: string[] = []
  let until: number | null = null
  for (let page = 0; page < 5; page++) {
    const q = new URLSearchParams({ limit: '100', ...(teamId ? { teamId } : {}), ...(until ? { until: String(until) } : {}) })
    let res: Response
    try {
      res = await fetch(`${API}/v9/projects/${encodeURIComponent(projectId)}/domains?${q}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    } catch {
      return { ok: false, error: 'Vercel did not answer.' }
    }
    if (!res.ok) return { ok: false, error: `Vercel answered ${res.status}.` }
    const json = (await res.json().catch(() => ({}))) as { domains?: { name?: string }[]; pagination?: { next?: number | null } }
    for (const d of json.domains ?? []) if (d.name) names.push(d.name)
    until = json.pagination?.next ?? null
    if (!until) break
  }
  return { ok: true, names }
}

export async function runProjectDomainWatch() {
  const listed = await projectDomainNames()
  // Not set up is not a failed run: a retry and an alert every week cannot fix it. The run's detail on Job health says it checked nothing.
  if (!listed.ok && listed.notSetUp) return { ok: true, skipped: listed.error, domains: 0, uncovered: [] as string[], emailed: false }
  if (!listed.ok) return { ok: false, error: listed.error, domains: 0, uncovered: [] as string[], emailed: false }
  const boards = await prisma.$queryRaw<{ host: string | null }[]>`
    SELECT lower("enabledFeatures"->'boardDomain'->>'host') AS host FROM "Institution" WHERE "enabledFeatures"->'boardDomain'->>'host' IS NOT NULL LIMIT 500`
  const uncovered = uncoveredDomains(listed.names, boards.map((b) => b.host).filter((h): h is string => !!h))
  captureServerEvent('system', 'project_domains_checked', { domains: listed.names.length, uncovered: uncovered.length })
  if (!uncovered.length || !process.env.RESEND_API_KEY) return { ok: true, domains: listed.names.length, uncovered, emailed: false }
  const headline = `${uncovered.length} domain${uncovered.length === 1 ? '' : 's'} on the Vercel project ${uncovered.length === 1 ? 'is' : 'are'} not in OUR_HOSTS`
  const list = uncovered.map((d) => `<li>${escapeHtml(d)}</li>`).join('')
  const html = emailDocument({
    preheader: `${headline}: the site shows them as an organization's job board.`,
    label: 'Web addresses',
    bodyHtml: `
      <p style="margin:0 0 6px;font-size:20px;font-weight:700;line-height:1.3">${escapeHtml(headline)}</p>
      <p style="margin:0 0 14px;font-size:14px;color:#55606e">The site treats any address it does not know as an organization's job board, so these show a "not connected" board page instead of the site. Ask Claude to add them to OUR_HOSTS (src/lib/regions/board-domain.ts) and project-domains.json, or remove them from the Vercel project if they are not used.</p>
      <ul style="margin:0;padding-left:18px;font-size:14px">${list}</ul>`,
  })
  const text = `${headline}.\n\n${uncovered.join('\n')}\n\nThe site treats them as an organization's job board. Add them to OUR_HOSTS (src/lib/regions/board-domain.ts) and project-domains.json, or remove them from the Vercel project.`
  const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({ from: `NextChapter Support <${SUPPORT}>`, to: ADMIN_TO, subject: headline, html, text })
  if (error) console.error('Project domain watch email failed:', error)
  return { ok: true, domains: listed.names.length, uncovered, emailed: !error }
}
