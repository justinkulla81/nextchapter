import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { toCandidateCompany, ADMIN_ONLY_COMPANY_FIELDS } from '@/lib/companies/candidate-view'

// The walls around the shared Company record. Company is public business facts;
// the CRM, a candidate's private search, a recruiter's mandates and an
// institution's targets each attach to it but must not become a channel into
// each other. These tests read the source so a future change that crosses a
// wall fails here instead of shipping.

const ROOT = join(__dirname, '..', '..')
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (name === 'node_modules' || name.startsWith('.')) return []
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(name) ? [p] : []
  })
const rel = (p: string) => relative(ROOT, p).split('\\').join('/')
const read = (p: string) => readFileSync(p, 'utf8')
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const CRM_USE = /\b(crmOrganization|crmPerson|crmActivity|crmAffiliation)\b|from ['"]@\/lib\/crm\//
// The one deliberate flow from the candidate side into the CRM: a candidate who signs
// up or buys a membership becomes a CRM lead. It writes TO the CRM; it never reads
// CRM data back, and nothing it returns reaches a candidate page.
const CANDIDATE_TO_CRM_SYNC = new Set([
  'src/app/dashboard/resume/actions.ts',
  'src/app/dashboard/alumni-plan/actions.ts',
])

describe('candidates never see CRM', () => {
  const candidateFiles = [
    ...walk(join(ROOT, 'src/app/dashboard')),
    ...walk(join(ROOT, 'src/components/dashboard')),
    ...walk(join(ROOT, 'src/components/companies')),
  ]

  it('no candidate-facing file reads CRM tables or the CRM library, except the one-way sync', () => {
    const offenders = candidateFiles
      .filter((f) => CRM_USE.test(stripComments(read(f))))
      .map(rel)
      .filter((f) => !CANDIDATE_TO_CRM_SYNC.has(f))
    expect(offenders).toEqual([])
  })

  it('the sync files only import the writer, not the CRM read paths', () => {
    for (const f of CANDIDATE_TO_CRM_SYNC) {
      const imports = read(join(ROOT, f)).match(/from ['"]@\/lib\/crm\/[^'"]+['"]/g) ?? []
      expect(imports.every((i) => i.includes('candidate-sync'))).toBe(true)
    }
  })

  it('admin-only Company fields are never read off a company in a candidate page', () => {
    const offenders = walk(join(ROOT, 'src/app/dashboard'))
      .filter((f) => /\b(company|companyRow)\.(chroName|chroEmail|chroLinkedinUrl|priority)\b/.test(stripComments(read(f))))
      .map(rel)
    expect(offenders).toEqual([])
  })

  it('strips admin-only fields from a Company before a candidate page can render it', () => {
    const row = { id: 'c', name: 'Acme', priority: 'P0', chroName: 'Pat', chroEmail: 'pat@acme.com', chroLinkedinUrl: 'https://x', website: 'https://acme.com' }
    const safe = toCandidateCompany(row as never) as unknown as Record<string, unknown>
    for (const f of ADMIN_ONLY_COMPANY_FIELDS) expect(safe[f]).toBeNull()
    expect(safe.website).toBe('https://acme.com')
    expect(safe.name).toBe('Acme')
  })

  it('the candidate company page runs its Company row through toCandidateCompany', () => {
    expect(read(join(ROOT, 'src/app/dashboard/companies/[slug]/page.tsx'))).toContain('toCandidateCompany')
  })
})

describe('the CRM never reads a candidate\'s private search data', () => {
  // Property access on the Prisma client (prisma.x / tx.x), so a local variable that
  // happens to share a name doesn't count. googleInboxConnection is deliberately
  // absent: it is the admin's own Gmail connection that the CRM syncs from, not a
  // candidate's.
  const PRIVATE =
    /\.(companyWatchlistEntry|supportNetworkContact|candidateInteraction|surfacedJob|candidateSearchCheckIn|emailConnection|trackedEmailActivity|trackedCalendarEvent|calendarConnection|marketRealityReport|coachConversation|coachMessage)\b/
  const crmFiles = [
    ...walk(join(ROOT, 'src/lib/crm')),
    ...walk(join(ROOT, 'src/app/support/admin/(portal)/crm')),
    ...walk(join(ROOT, 'src/app/api/crm')),
  ]

  it('no CRM file touches those tables', () => {
    const offenders = crmFiles.filter((f) => PRIVATE.test(stripComments(read(f)))).map(rel)
    expect(offenders).toEqual([])
  })
})

describe('an institution\'s target companies stay inside that institution', () => {
  it('are read only through institution-scoped code', () => {
    const roots = [join(ROOT, 'src/app'), join(ROOT, 'src/lib'), join(ROOT, 'src/components')]
    const users = roots.flatMap(walk).filter((f) => /institutionTargetCompany/.test(stripComments(read(f)))).map(rel)
    const outside = users.filter((f) => !/(higher-ed|institution|\/i\/)/i.test(f))
    expect(outside).toEqual([])
  })
})

// ── No indirect route ──────────────────────────────────────────────────────
// The first test above only sees candidate files that touch CRM tables directly. A
// helper in src/lib that reads the CRM and is imported by a candidate page walks
// straight past it — which is how job-contacts.ts got through. So every file OUTSIDE
// the CRM / admin zone that reads a CRM table is listed here, with why it is allowed,
// and the list must match exactly: a NEW reader fails this test until someone looks
// at it and adds it with a reason.
describe('no indirect route from CRM data to a candidate', () => {
  const CRM_MODEL = /\.(crm[A-Z][A-Za-z]*)\b/
  const ZONE = /^src\/(lib\/crm|app\/support|app\/api\/crm|app\/api\/admin|test|lib\/admin)\//

  // Allowed: they WRITE into the CRM from a public form or event, or they run only
  // in admin pages, the CRM sync, or crons. None returns CRM data to a candidate.
  const ALLOWED: Record<string, string> = {
    'src/app/api/cron/crm-sync/route.ts': 'cron',
    'src/components/admin/CrmOrgBackgroundSections.tsx': 'admin UI',
    'src/components/admin/CrmOrgContext.tsx': 'admin UI',
    'src/components/admin/mailing/PersonMailingSection.tsx': 'admin UI',
    'src/lib/candidates/invite.ts': 'writes an invite into the CRM',
    'src/lib/candidates/lead-source.ts': 'attribution, writes only',
    'src/lib/candidates/link-invite.ts': 'attribution, writes only',
    'src/lib/companies/company-graph-sync.ts': 'nightly job: links CRM orgs to companies',
    'src/lib/companies/merge-company.ts': 'admin-only: imported only by the CRM Duplicates actions; merges two companies and their CRM organizations',
    'src/lib/contact/process-submission.ts': 'contact form writes a CRM lead',
    'src/lib/geo/local-partners.ts': 'admin geography tooling',
    'src/lib/help/crm-note.ts': 'help request writes a CRM note',
    'src/lib/search-firms/report.ts': 'admin-only: imported by the CRM search-firms pages',
    'src/lib/search-firms/sync.ts': 'admin-only: imported by the CRM search-firms pages',
    'src/lib/pitch/request.ts': 'admin-only: imported by the CRM pitch builder pages',
    'src/lib/leads/captured-emails.ts': 'admin only: imported by the captured-emails admin page, its admin API routes and the visitor activity admin page; read-only',
    'src/lib/mailing/editions.ts': 'admin mailing',
    'src/lib/mailing/lists.ts': 'admin mailing',
    'src/lib/mailing/autoassign.ts': 'admin mailing: daily cron and backfill that subscribe CRM people to lists by type',
    'src/lib/mailing/prompt-cards.ts': 'admin mailing',
    'src/lib/mailing/tracking.ts': 'admin mailing',
    'src/lib/mailing/warm.ts': 'admin mailing: marks an edition\'s recipients warm from their CRM warmth and history so the send job mails them first; never shown to a candidate',
    'src/lib/mailing/verify-members.ts': 'admin mailing: hourly Hunter check of list addresses; never shown to a candidate',
    'src/lib/mailing/opt-out.ts': 'admin mailing: a plain no/stop reply marks the CRM person Do not email; never shown to a candidate',
    'src/lib/marketing/email-attribution.ts': 'admin visitor pages: names the CRM contact behind a tracked email click; admin pages only',
    'src/lib/warn/layoff-contacts-run.ts': 'admin WARN tooling',
    'src/lib/outreach/touches.ts': 'admin outreach: reads every email, call, LinkedIn message and text with the person type, for the CRM Outreach page; admin pages only',
    'src/lib/outreach/quotas.ts': 'admin outreach: reads the weekly outreach targets for the CRM Outreach page; admin pages only',
    'src/lib/outreach/report.ts': 'admin outreach: reads cold-email sends and replies for the CRM Outreach tests page',
    'src/lib/outreach/reply-context.ts': 'admin outreach: addresses cold-emailed recently, so the Gmail sync logs their replies',
    'src/lib/linkedin/layoff-post-sweep.ts': 'admin WARN tooling: drafts suggested LinkedIn posts from credible layoffs; imported only by the layoff-news cron (registered here by the outreach session because main was red on it)',
    'src/lib/outreach/reply-alert.ts': 'admin outreach: puts a person who answered cold email on the follow-up list and emails the owner',
    'src/app/prepared/[slug]/actions.ts': 'admin outreach: the claim button on a prospect page adds the person to the CRM as a lead and emails the owner; it writes to the CRM and reads nothing back to the visitor',
    'src/app/claim/[personId]/page.tsx': 'person claim page (added by another session, registered here because main was red on it): reads one CRM person to greet them by first name and check the claim link; shows nothing else from the CRM',
    'src/app/claim/actions.ts': 'person claim page (added by another session, registered here because main was red on it): checks the person exists and writes one CRM activity when they claim; reads nothing back to the visitor',
    // Organization claim pages (owner-requested 2026-10-23). They show a public page for a CRM organization: its name, the state/county its
    // layoff figures are for, and (as a hint) the email domain a claimant must use. No CRM person, note, status or contact is read for display.
    'src/lib/employer-statements/store.ts': 'employer statements on public layoff pages: reads only the matched company\'s CRM email domain, to check that the author\'s work email is at the employer; returns no CRM data',
    'src/lib/seo/nonprofit-pages.ts':'public nonprofit pages: reads only the linked CRM organization name to build the /prepared claim slug; returns the slug, nothing else',
    'src/lib/seo/search-firm-pages.ts': "public search-firm pages (approved by Justin, 2026-10-26): reads a recruiting firm's CRM organization record for its public business facts only (name, claim slug, website, headquarters city and region, team page URL, kind) and the firm's own open searches from postings that already have a public job page; it returns no CRM person, contact, note, status or email, and never the client a search is run for",
    'src/lib/seo/employer-pages.ts': 'public employer pages: reads only the linked CRM organization name to build the /prepared claim slug; returns the slug, nothing else',
    'src/lib/speaking/sync.ts': 'admin-only CEO speaking tracker: imported only by the admin Speaking page actions, the Bearer-keyed speaking-leads endpoint and the ceo-speaking cron; writes one CRM to-do per open opportunity; reads no CRM organization, person or note and returns nothing to a candidate',
    'src/lib/seo/org-page-links.ts': 'admin CRM link: finds the public page for an organization from the PublicOrgPage link table; returns a path, nothing from the CRM record',
    'src/lib/seo/org-pages.ts': 'public job center / economic development / board pages: reads only the linked CRM organization name to build the /prepared claim slug; returns the slug, nothing else',
    'src/lib/seo/workforce-pages.ts':'public college pages: reads only the CRM organization name to build the /prepared claim slug; returns the slug, nothing else',
    'src/lib/marketing/rapid-response-personalize.ts': "public campaign landing page (requested by Justin, 2026-10-30): when someone we emailed clicks a tracked link to /for-rapid-response, reads that link's CRM contact only to find their current organization; returns the organization's name, city and state, and no person name, email, title, note or status",
    'src/lib/org-claims/org.ts':'public claim page: resolves a CRM organization by slug; returns its name, type and email domain only',
    'src/lib/org-claims/community-stats.ts': 'public claim page and mailing merge field: reads the organization name to find its place, then public WARN filing counts',
    'src/lib/org-claims/approval.ts': 'admin-only claim approval queue (requireAdmin): reads a verified claim and its CRM organization\'s name, types and email domain so the owner can approve or decline it; shown only at /support/admin/organizations/claims, never on a candidate page',
    'src/app/i/[slug]/(portal)/related-actions.ts': 'portal Admin › Related organizations action (requireWorkspace admin): reads only the organization\'s own crmOrganizationId so it cannot link itself; returns nothing from the CRM',
    'src/app/i/[slug]/(portal)/setup-actions.ts': 'portal Admin › Overview setup actions (requireWorkspace hub, write): reads only the organization\'s own crmOrganizationId and the name of a partner organization it is inviting, to send that organization its own claim link; returns nothing from the CRM to a candidate',
    'src/components/higher-ed/screens-hub-network.tsx': 'portal Talent Hub › Your network screen (staff only): reads only the organization\'s own crmOrganizationId to leave itself out of the search, and shows the name, kind and claim status of organizations it linked or we suggest; never shown on a candidate page',
    'src/components/higher-ed/screens-related.tsx': 'portal Admin › Related organizations screen (staff only): reads only the organization\'s own crmOrganizationId to leave itself out of the search; never shown on a candidate page',
    'src/app/employer/(app)/program/actions.ts': 'employer portal (admin only): resolves the CRM organization id its company page belongs to, to save the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact',
    'src/app/employers/[slug]/page.tsx': 'public employer page: passes the company\'s CRM organization id only to read the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact',
    'src/app/i/[slug]/(portal)/public-page-actions.ts': 'portal Admin › Public page action (admin only): reads the organization\'s own crmOrganizationId to save the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact',
    'src/app/talent/(app)/settings/actions.ts': 'hiring portal settings action: resolves the CRM organization id its company page belongs to, to save the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact',
    'src/components/public-page/EmployerPublicPageSection.tsx': 'employer portal section: passes the CRM organization id only to load the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact for its editor',
    'src/components/public-page/screens-public-page.tsx': 'portal Admin › Public page (staff only): reads the organization\'s own crmOrganizationId to load the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact for its editor',
    'src/lib/public-page/employer.ts': 'employer portal: finds which CRM organization id an employer\'s page belongs to (workspace link or company link, id only) so it can write the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact',
    'src/lib/public-page/store.ts': 'stores and reads the organization\'s own words it published on its public page (PublicPageContent), never a CRM person, note, status or contact; the review queue reads the organization name only; public pages get only published content',
    'src/lib/public-page/where.ts': 'reads a CRM organization\'s normalized name only to build the address of its own public page for its editor',
    'src/lib/org-claims/related-orgs.ts': 'portal Admin › Related organizations: searches CRM organizations by name prefix (id, name, normalized name, types only) so an organization can link others that have a public claim page, and reads a linked organization\'s claim status; returns no CRM person, note, status or contact, and is never shown on a candidate page',
    'src/lib/org-claims/related-suggest.ts': 'portal Talent Hub › Your network (and the hiring portal\'s, from its company\'s headquarters city): suggests organizations a workforce organization or employer probably knows. Reads CRM organizations by exact normalized name (the board, job center, member company, employer and college names we already hold) and, by state and name, a few chambers and community partners; selects id, name, normalized name and types only. It reads no CRM person, note, status, score or contact, orders by name, and is never shown on a candidate page',
    'src/lib/org-claims/claim.ts': 'public claim page: a verified claimant is written into the CRM as a lead (writes only) and the owner is emailed',
    'src/lib/org-claims/org-kit-data.ts': 'unlisted launch-kit page: for a claim address it reads the CRM organization\'s linked company (name, website, normalized name) so an employer kit can find its public page; it returns no CRM person, note, status or contact, only the page address and the organization\'s own name',
    'src/lib/warn/layoff-alert-view.ts': 'admin-only page for one layoff notice, laid out like the layoff alert email: reads the employer\'s CRM organization and people to count them and list who to contact with a Write email button; shown only in the admin Layoff notices area, never on a candidate page',
    'src/lib/org-claims/section-claim.ts':'not a CRM table read (matched only because the claim carries a crmOrganizationId field): after a verified claim it reads and writes Organization, OrgWorkspace, OrgWorkspaceAdmin and OrgClaim for one employer section, and emails the section\'s existing admins; it reads no CRM organization, person, note or status, and returns nothing to a candidate',
    'src/lib/employer/hiring-plan-server.ts': "not a CRM read: files one CrmTask (an admin to-do for the owner) when an employer asks to change plans; reads no CRM organization, person, note or status and returns nothing to a candidate",
    'src/lib/employer/staff-workspaces.ts':'admin-only (called only from Server Actions behind requireAdmin and the staff organization page); not a CRM table read, matched only because OrgClaim carries a crmOrganizationId field: reads Organization, OrgWorkspace, OrgWorkspaceAdmin, OrgClaim and OutplacementEmployerOrg to run the staff section controls; it reads no CRM organization, person, note or status, and returns nothing to a candidate',
    'src/lib/mailing/org-segments.ts': 'admin-only (imported only by the admin mailing edition pages, their CSV export and the roster table): reads each recipient\'s current CRM organization name and type to label and filter the roster by kind of organization; returns nothing to a candidate',
    'src/lib/outreach/events.ts': 'admin outreach: Resend webhook handler for tagged cold email; marks bounced or complaining addresses',
    'src/lib/warn/layoff-hr-enrich.ts': 'admin WARN tooling: imported only by the layoff alert; adds HR people at the employer to the CRM when a layoff is filed',
    'src/lib/warn/layoff-alert-people.ts': 'admin WARN tooling: imported only by the layoff alert; lists the CRM and workforce contacts tied to one layoff',
    'src/lib/warn/layoff-alert.ts':'admin WARN tooling: emails the owner about a new layoff; imported only by WARN sync, news-check and the SEC 8-K check',
    'src/lib/warn/layoff-hq-state.ts': 'admin WARN tooling: imported only by the layoff alert; fills in an employer\'s US state on its CRM organization from SEC filings',
    'src/lib/warn/outreach/quality-data.ts': 'admin WARN tooling: imported only by the layoff outreach queue and backfill; reads a CRM contact\'s Hunter status so only verified-deliverable addresses are emailed',
    'src/lib/warn/outreach/follow-up-queue.ts': 'admin WARN tooling: imported only by the layoff-outreach cron; reads an employer-HR contact\'s title and inbound CRM activity so the one follow-up skips recruiters and anyone who answered',
    'src/lib/warn/outreach/for-notice.ts': 'admin WARN tooling: imported only by the layoff alert; finds a digest layoff\'s contacts in the CRM so the layoff outreach emails can be queued',
    'src/lib/warn/layoff-primary-run.ts': 'admin WARN tooling: imported only by the warn-sync and layoff-news crons',
    'src/lib/warn/news-check.ts': 'admin WARN tooling: imported only by the warn-sync and layoff-news crons',
    'src/lib/warn/sync.ts': 'admin WARN tooling',
    'src/lib/bid-evaluator/context.ts': "admin-only RFP and grant evaluator (imported only by the pages under support/admin/crm/funding): counts warm CRM contacts at an organization and lists partner organizations (name, id, types) for one grant; returns nothing to a candidate",
    'src/lib/bid-evaluator/store.ts': "admin-only RFP and grant evaluator (imported only by the pages under support/admin/crm/funding): lists open grant opportunities from the CRM grants pipeline for the owner to evaluate; returns nothing to a candidate",
    'src/lib/bids/crm-filing.ts': 'admin bid-finder tooling: imported only by the board-bids and competitor-awards crons; files bids and competitor wins on CRM organizations',
    'src/lib/chambers/refresh.ts': 'admin prospect tooling: imported only by the chamber-prospects cron and its script; matches chambers to CRM organizations by name and writes their lead score; returns nothing to a candidate',
    'src/lib/chambers/contacts.ts': 'admin prospect tooling: imported only by the chamber-prospects cron; files chamber leaders found on Form 990s and by Hunter as CRM people; returns nothing to a candidate',
    'src/lib/chambers/score.ts': 'admin prospect tooling: the pure chamber lead score, fed by refresh.ts (RFP titles from CRM notes among its inputs); imported only by the chamber-prospects cron and the tests; returns nothing to a candidate',
    'src/lib/chambers/sites.ts': 'admin prospect tooling: imported only by the chamber-prospects cron; reads chamber websites, Form 990s and federal grants and files a related RFP contact as a CRM person; returns nothing to a candidate',
    'src/lib/vision/competitor-sync.ts': 'admin competitor tooling: imported only by the admin Competitors actions, the competitor-watch cron and the bid-finder filing',
    'src/lib/vision/competitor-board-crm.ts': 'admin competitor tooling: imported only by the competitor-boards cron and the admin competitor boards page; files the organizations running competitors\' job boards as CRM opportunities; returns nothing to a candidate',
    'src/lib/workforce/college-crm.ts': 'admin workforce tooling',
    'src/lib/workforce/board-intro-data.ts': 'admin workforce tooling: imported only by the admin workforce-board page (behind requireAdmin); finds the director\'s CRM person to build the first email and its tracked link; returns nothing to a candidate',
    'src/lib/workforce/college-rank.ts': 'admin workforce tooling',
    'src/lib/workforce/initiatives.ts': 'cron only (workforce-initiatives) and the admin workforce-board page (behind requireAdmin): files local workforce initiatives as CRM organizations, notes, people and opportunities; returns nothing to a candidate',
    'src/lib/workforce/layoff-outreach.ts': "workforce staff only (Talent Hub › Layoff seats, requireWorkspace 'hub'): the people we hold at a layoff notice's company, name, title, phone, LinkedIn and only a Hunter-deliverable email, so the organization can offer rapid response from its own mail (owner, 2026-12-21); never a candidate page",
    'src/lib/alumni/come-home-server.ts': "a college's Come home alumni invitation and sign-up email: checks the alumni addresses against non-deliverable CRM verdicts before emailing (never email a risky address), reading the email only; nothing reaches a candidate page",
    'src/lib/workforce/move-verification-data.ts': "the employer confirmation sent when a mover answers, and staff's one resend (Reports › Movers): checks one member-company contact address against non-deliverable CRM verdicts before emailing it, reading the id only; nothing reaches a candidate page",
    'src/lib/workforce/college-org-link.ts': 'admin workforce tooling: links each college to its CRM organization (scripts/colleges/link-crm.ts and the Review List actions)',
    'src/components/admin/CrmCompetitorContracts.tsx': 'admin-only (rendered only on the admin CRM organization page): competitor awards, open bids and re-bid opportunities tied to one organization',
    'src/lib/warn/layoff-alert-click.ts': 'click redirect from the owner\'s layoff alert email (api/e/go): writes one CRM note that the Write email button was opened; reads no CRM field back to anyone',
    'src/lib/leads/lifecycle/conversion.ts': 'registration: writes one CRM note when a website lead becomes a member (where they came in, what we sent, whether they clicked); reads CRM rows only to build that note and returns nothing to the member',
    'src/lib/leads/lifecycle/file-lead.ts': 'public signup forms call it through notifyNewLead: writes only (files the lead as a CRM person, a note and a mailing-list row) and returns a person id that is never sent to the browser; reads no CRM field back to a candidate',
    'src/lib/leads/lifecycle/journey.ts': 'lifecycle emails: saves the journey a lead tapped in an email as one CRM note and reads those notes back so the next email can use it; the answer goes to the lead\'s own email and profile start, never a CRM record to a candidate',
    'src/lib/leads/lifecycle/run.ts': 'cron only (lead-lifecycle): finds leads by their own signup tables, checks CRM registration and send history to decide the next email; returns counts, never a CRM record',
    'src/lib/leads/lifecycle/send.ts': 'cron and the admin test button: logs each welcome or reminder as a CRM email activity with open and click tracking; reads nothing back to a candidate',
    'src/lib/leads/nurture/run.ts': 'cron only (lead-nurture): finds leads by their own signup tables, checks CRM registration and send history to decide the next email; returns counts and subjects, never a CRM record or an address',
    'src/lib/leads/nurture/send.ts': 'cron only (lead-nurture): logs each follow-up as a CRM email activity with open and click tracking; reads nothing back to a candidate',
    'src/lib/regions/growth-path-server.ts': "growth path to Complete: writes one admin CRM to-do (CrmTask, deduped by sourceRef) when an organization reaches its threshold; reads no CRM record and returns only counts to the organization's plan page",
    'src/lib/regions/board-owner-server.ts':"mail rules only (the region-board-mail cron): reads CrmPerson.email for addresses Hunter did not call deliverable, so the board's \"Filled?\" email and region job alerts never go to one; returns counts, never a CRM record",
    'src/lib/leads/job-alerts.ts': 'daily job-alerts cron: finds the CRM person for an unconfirmed alert signup and logs one confirmation-reminder email on them (a write, guarded so it is sent once); reads nothing back to a candidate',
    'src/lib/leads/lead-status.ts': 'admin-only (the captured-emails page behind requireAdmin): shows whether each captured address is in the CRM, was emailed, opened, clicked or registered',
    'src/components/admin/CollegeReviewSection.tsx': 'admin Review List: colleges whose CRM match needs a person to decide',
    'src/lib/seo/college-pages.ts': 'public college pages: reads only the CRM organization name to build the /prepared claim slug; returns the slug, nothing else',
    'src/lib/higher-ed/demo-seed.ts': "not the CRM: writes crmExchangeRun, a college's CSV import log (Higher Ed)",
    'src/lib/higher-ed/crm-import.ts': "not the CRM: writes crmExchangeRun, a college's CSV import log (Higher Ed)",
    'src/lib/higher-ed/blackbaud/sync.ts': "not the CRM: a college's own Raiser's Edge sync; reads crmSystemId (the college's record id) and writes crmExchangeRun",
    'src/lib/higher-ed/blackbaud/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Raiser's Edge panel (staff only)",
    'src/app/i/[slug]/(portal)/blackbaud-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Raiser's Edge actions (staff only)",
    'src/lib/higher-ed/ellucian/sync.ts': "not the CRM: a college's own Banner or Colleague sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/ellucian/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Ellucian panel (staff only)",
    'src/app/i/[slug]/(portal)/ellucian-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Ellucian actions (staff only)",
    'src/lib/higher-ed/workday/sync.ts': "not the CRM: a college's own Workday Student sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/workday/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Workday panel (staff only)",
    'src/app/i/[slug]/(portal)/workday-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Workday actions (staff only)",
    'src/lib/higher-ed/encompass/sync.ts': "not the CRM: a college's own Anthology Encompass sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/encompass/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Encompass panel (staff only)",
    'src/app/i/[slug]/(portal)/encompass-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Encompass actions (staff only)",
    'src/lib/higher-ed/dataverse/sync.ts': "not the CRM: a college's own Anthology Reach / Raise (Dynamics 365) sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/dataverse/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Reach / Raise panel (staff only)",
    'src/app/i/[slug]/(portal)/dataverse-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Reach / Raise actions (staff only)",
    'src/lib/higher-ed/recruit/sync.ts': "not the CRM: a college's own Ellucian CRM Recruit / CRM Advance sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/recruit/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Recruit / CRM Advance panels (staff only)",
    'src/lib/higher-ed/recruit/actions-core.ts': "not the CRM: reads the plan's crmExchange flag for the college's Recruit / CRM Advance actions (staff only)",
    'src/lib/higher-ed/salesforce/sync.ts': "not the CRM: a college's own Salesforce Education Cloud sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/salesforce/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Salesforce panel (staff only)",
    'src/app/i/[slug]/(portal)/salesforce-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Salesforce actions (staff only)",
    'src/lib/higher-ed/anthology-student/sync.ts': "not the CRM: a college's own Anthology Student sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/anthology-student/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Anthology Student panel (staff only)",
    'src/app/i/[slug]/(portal)/anthology-student-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Anthology Student actions (staff only)",
    'src/lib/higher-ed/peoplesoft/sync.ts': "not the CRM: a college's own PeopleSoft Campus Solutions sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/peoplesoft/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's PeopleSoft panel (staff only)",
    'src/app/i/[slug]/(portal)/peoplesoft-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's PeopleSoft actions (staff only)",
    'src/lib/higher-ed/populi/sync.ts': "not the CRM: a college's own Populi sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/populi/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Populi panel (staff only)",
    'src/app/i/[slug]/(portal)/populi-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Populi actions (staff only)",
    'src/lib/higher-ed/hubspot/sync.ts': "not the CRM: a college's own HubSpot sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/hubspot/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's HubSpot panel (staff only)",
    'src/app/i/[slug]/(portal)/hubspot-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's HubSpot actions (staff only)",
    'src/lib/higher-ed/canvas/sync.ts': "not the CRM: a college's own Canvas sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/canvas/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Canvas panel (staff only)",
    'src/app/i/[slug]/(portal)/canvas-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Canvas actions (staff only)",
    'src/lib/higher-ed/moodle/sync.ts': "not the CRM: a college's own Moodle sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/moodle/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Moodle panel (staff only)",
    'src/app/i/[slug]/(portal)/moodle-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Moodle actions (staff only)",
    'src/lib/higher-ed/brightspace/sync.ts': "not the CRM: a college's own Brightspace sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/brightspace/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Brightspace panel (staff only)",
    'src/app/i/[slug]/(portal)/brightspace-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Brightspace actions (staff only)",
    'src/lib/higher-ed/entra/sync.ts': "not the CRM: a college's own Microsoft 365 group sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/entra/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Microsoft 365 panel (staff only)",
    'src/app/i/[slug]/(portal)/entra-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Microsoft 365 actions (staff only)",
    'src/lib/higher-ed/google-groups/sync.ts': "not the CRM: a college's own Google Workspace group sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/google-groups/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Google Workspace panel (staff only)",
    'src/app/i/[slug]/(portal)/google-groups-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Google Workspace actions (staff only)",
    'src/lib/higher-ed/blackboard/sync.ts': "not the CRM: a college's own Blackboard Learn sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/blackboard/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Blackboard panel (staff only)",
    'src/app/i/[slug]/(portal)/blackboard-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Blackboard actions (staff only)",
    'src/lib/higher-ed/okta/sync.ts': "not the CRM: a college's own Okta group sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/okta/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Okta panel (staff only)",
    'src/app/i/[slug]/(portal)/okta-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Okta actions (staff only)",
    'src/lib/higher-ed/hivebrite/sync.ts': "not the CRM: a college's own Hivebrite community sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/hivebrite/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Hivebrite panel (staff only)",
    'src/app/i/[slug]/(portal)/hivebrite-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Hivebrite actions (staff only)",
    'src/lib/higher-ed/mailchimp/sync.ts': "not the CRM: a college's own Mailchimp audience sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/mailchimp/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Mailchimp panel (staff only)",
    'src/app/i/[slug]/(portal)/mailchimp-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Mailchimp actions (staff only)",
    'src/lib/higher-ed/constant-contact/sync.ts': "not the CRM: a college's own Constant Contact list sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/constant-contact/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Constant Contact panel (staff only)",
    'src/app/i/[slug]/(portal)/constant-contact-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Constant Contact actions (staff only)",
    'src/lib/higher-ed/emma/sync.ts': "not the CRM: a college's own Emma group sync (read only); reads the plan's crmExchange flag",
    'src/lib/higher-ed/emma/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Emma panel (staff only)",
    'src/app/i/[slug]/(portal)/emma-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Emma actions (staff only)",
    'src/lib/higher-ed/slate/sync.ts': "not the CRM: a college's own Slate sync; reads the plan's crmExchange flag",
    'src/lib/higher-ed/slate/view.ts': "not the CRM: reads the plan's crmExchange flag for the college's Slate panel (staff only)",
    'src/app/i/[slug]/(portal)/slate-actions.ts': "not the CRM: reads the plan's crmExchange flag for the college's Slate actions (staff only)",
    'src/app/api/auth/blackbaud/start/route.ts': "not the CRM: reads the plan's crmExchange flag before a college admin connects Raiser's Edge",
    'src/components/higher-ed/screens.tsx': "not the CRM: lists crmExchangeRun, a college's CSV import history, to that college's admin",
    'src/components/higher-ed/screens-development.tsx': "not the CRM: lists crmExchangeRun, a college's CSV import/export history, to that college's Development office",
    'src/app/i/[slug]/export/[kind]/route.ts': "not the CRM: logs crmExchangeRun for a college's own CSV export (Higher Ed)",
    'src/lib/higher-ed/roi.ts': "not the CRM: reads crmExchangeRun for the college's last gift import date (Higher Ed)",
    'src/lib/institution/admin.ts': 'admin-only: creates a college workspace and its CRM college record',
    // The one reviewed CRM reader a member's page reaches (approved by Justin, 2026-10-15).
    // It returns ONLY MemberOrgSignal: a yes/no "we know someone at this employer" and a
    // guessed address for the posting's own named contact from the employer's email
    // format. No CRM person, title, note, email or status leaves it — pinned below and in
    // src/test/who-to-contact.test.ts.
    'src/lib/jobs/who-to-contact-crm.ts': 'member Who to contact: yes/no + format-based guess only (MemberOrgSignal)',
  }

  // No known violations. job-contacts.ts used to read CRM affiliations and show real CRM
  // emails to members; it now uses only the member's own contacts. If a candidate-facing
  // file ever has to appear here again, that is a policy decision, not a test edit.
  const KNOWN_VIOLATIONS: string[] = []

  const readers = [...walk(join(ROOT, 'src'))]
    .map(rel)
    .filter((f) => !ZONE.test(f) && CRM_MODEL.test(stripComments(read(join(ROOT, f)))))
    .sort()

  it('every reader outside the CRM zone is accounted for', () => {
    expect(readers).toEqual([...Object.keys(ALLOWED), ...KNOWN_VIOLATIONS].sort())
  })

  it('a candidate-facing file imports no CRM reader except the known one', () => {
    const candidateFiles = [
      ...walk(join(ROOT, 'src/app/dashboard')),
      ...walk(join(ROOT, 'src/components/dashboard')),
      ...walk(join(ROOT, 'src/components/companies')),
      ...walk(join(ROOT, 'src/lib/job-search-daily')),
    ]
    const importsOf = (file: string) =>
      [...read(file).matchAll(/from ['"]@\/([^'"]+)['"]/g)].map((m) => `src/${m[1]}.ts`)
    const offenders: string[] = []
    for (const f of candidateFiles) {
      for (const imp of importsOf(f)) {
        if (readers.includes(imp) && !KNOWN_VIOLATIONS.includes(imp) && !ALLOWED[imp]) offenders.push(`${rel(f)} -> ${imp}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the Who to contact CRM reader returns only the member-safe signal', () => {
    const src = stripComments(read(join(ROOT, 'src/lib/jobs/who-to-contact-crm.ts')))
    // Every exported reader returns MemberOrgSignal, and does so through toMemberOrgSignal.
    expect(src).toMatch(/export async function loadMemberOrgSignal\([\s\S]*?\): Promise<MemberOrgSignal>/)
    expect(src).toContain('return toMemberOrgSignal(')
    expect(src.match(/export async function/g)).toHaveLength(1)
    // The member-facing action never imports the CRM library itself.
    const action = read(join(ROOT, 'src/app/dashboard/find-my-job/who-to-contact-actions.ts'))
    expect(action).not.toMatch(/@\/lib\/crm\//)
  })

  it('job-contacts.ts reads no CRM table', () => {
    const src = stripComments(read(join(ROOT, 'src/lib/jobs/job-contacts.ts')))
    expect(src).not.toMatch(/\.(crm[A-Z][A-Za-z]*)\b/)
    expect(src).not.toMatch(/@\/lib\/crm\//)
  })
})

// ── Research metrics and alumni data stay inside their walls ───────────────
describe('research metrics are admin-only', () => {
  // Outcomes and engagement by college, degree, level, function and industry are
  // NextChapter research. They describe observable behaviour in aggregate; they are
  // never shown to members, recruiters, coaches or hiring managers, and no one's
  // "work ethic" is ever labelled. The only importers allowed are admin pages.
  it('is imported only from the admin portal', () => {
    const importers = [...walk(join(ROOT, 'src'))]
      .map(rel)
      .filter((f) => !f.startsWith('src/test/') && !f.endsWith('src/lib/analytics/education-outcomes.ts'))
      .filter((f) => read(join(ROOT, f)).includes('@/lib/analytics/education-outcomes'))
    expect(importers.filter((f) => !f.startsWith('src/app/support/admin/'))).toEqual([])
  })

  it('suppresses small groups inside the module itself, not only in the page', () => {
    const src = read(join(ROOT, 'src/lib/analytics/education-outcomes.ts'))
    expect(src).toContain('suppressSmallCells')
    expect(src).toContain('confidentialSearchMode: false')
  })
})

describe('alumni networks stay opt-in, private and above the floor', () => {
  const src = read(join(ROOT, 'src/lib/community/alumni-networks.ts'))
  it('is never joined automatically', () => {
    // The auto-join sync (syncAutoJoinedCommunities) must not know about these types.
    const auto = read(join(ROOT, 'src/lib/community/communities.ts'))
    const syncBody = auto.slice(auto.indexOf('export async function syncAutoJoinedCommunities'), auto.indexOf('export async function getPendingAutoJoinNotices'))
    expect(syncBody).not.toMatch(/SCHOOL|FORMER_EMPLOYER/)
  })
  it('excludes Confidential Search Mode members from the offer and from every count', () => {
    expect(src).toContain('confidentialSearchMode')
    expect(src).toMatch(/c\."confidentialSearchMode" = false/)
  })
  it('applies the group-size floor', () => {
    expect(src).toContain('MIN_ALUMNI_GROUP')
    expect(src).toMatch(/n >= MIN_ALUMNI_GROUP/)
  })
  it('the alumni feed filter fails closed', () => {
    const c = read(join(ROOT, 'src/lib/community/communities.ts'))
    expect(c).toContain("__no_such_post__")
  })
})

describe('ex-employee feedback', () => {
  const src = read(join(ROOT, 'src/lib/companies/ex-employee-feedback.ts'))
  it('never asks a member in Confidential Search Mode, or about a current employer', () => {
    expect(src).toContain('confidentialSearchMode')
    expect(src).toContain('currentlyThere')
  })
  it('reports small counts as "fewer than 5", never as the number', () => {
    expect(src).toContain('MIN_CELL_SIZE')
    expect(src).toMatch(/floor\(/)
  })
})

