// Program workspace screens for workforce customers (boards, economic
// development orgs, chambers): dashboard, member companies, layoffs,
// participants and kept-in-region. Counts under five show as "<5".

import { suggestRelated } from '@/lib/org-claims/related-suggest'
import { suggestionLine } from '@/lib/org-claims/related-suggest-rules'
import Link from 'next/link'
import { LayoffOutreachSection } from './screens-layoff-outreach'
import { Building2, Users } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { regionNotices } from '@/lib/higher-ed/rapid-response'
import { hubDashboard, hubLayoffs, keptInRegion, memberCompanies, seatRequests, small, type LocalSplit } from '@/lib/workforce/hub'
import { EmptyState } from '@/components/ui/empty-state'
import { StatTile } from './StatTile'
import { CompanyContactForm, CompanyRequestAnswer, HiringToggle, LayoffOpenToggle, LayoffSeatsForm, LocalAreaForm, MemberAccess, MemberCompanyForm, SeatRequestAnswer } from './HubForms'
import { ConfirmActionButton } from './ConfirmActionButton'
import { removeCompanyContactAction } from '@/app/i/[slug]/(portal)/hub-actions'
import { CONTACT_ROLE_LABELS, companyContacts, parseContactRoles } from '@/lib/workforce/member-contacts'
import { openCompanyRequests } from '@/lib/workforce/company-requests'
import { REQUEST_KIND_LABELS, offerLabel } from '@/lib/workforce/contact-roles'
import { BriefCard } from './BriefCard'
import { MemberProfileEditor } from './MemberProfileEditor'
import { ClaimsNextToLayoffs } from '@/components/workforce/ClaimsNextToLayoffs'
import { WeeklyEmailCard } from './WeeklyEmailCard'
import { weeklyEmailOn } from '@/lib/workforce/weekly-email'
import { readLocal } from '@/lib/workforce/local'
import { trackedMarketCodes } from '@/lib/workforce/org-markets-rules'
import { SetupSequence } from './SetupSequence'
import { setStaffMfaRequired, skipSetupStep } from '@/app/i/[slug]/(portal)/setup-actions'
import { saveTrackedIndustries } from '@/app/i/[slug]/(portal)/industry-actions'
import { markTodoDone, saveCampaignStep, startCampaign, saveMarkets, saveOrgStep, saveRegionStep, saveRulesStep, saveSetupDraft, sendSetupDraft, setTodoDismissed, startProgram } from '@/app/i/[slug]/(portal)/program-builder-actions'
import { eventTodos, loadProgramBuilder, setupTodosCard } from '@/lib/workforce/program-builder-data'
import { InviteSetupCard } from './InviteSetupCard'
import { SetupTodos } from './program-builder/SetupTodos'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { getSessionAal } from '@/lib/supabase/get-current-user'
import { planChangeMailto } from '@/lib/plans/entitlements'
import { getAwards, readRankingIndex } from '@/lib/rankings/store'
import { groupByMonth, viewAwards } from '@/lib/rankings/awards'
import { cityAwardKeys } from '@/lib/rankings/place-keys'
import { nextReserveDeadline } from './screens-hub-program'
import { ResponseFlow, loadFlowData } from './screens-hub-flow'
import { PortalHomeMore, PortalNeeds, PortalNumbers, PortalTable, type NeedsItem } from '@/components/partners/PortalHome'
import { PortalHomeLink } from '@/components/partners/PortalHomeLink'
import { OrgHomeHero } from '@/components/partners/OrgHomeHero'
import { seatPoolLeft } from '@/lib/workforce/seat-pool'
import { RapidOnboardingScreen } from './screens-rapid-onboarding'
import { teamSeatWhere, teamStep } from '@/lib/workforce/team-step'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { OrgRelocationNetwork } from './RelocationNetwork'
import { ExchangeTotalsNote } from './screens-member-loops'
import { checkinsEnough, gate, gateOpen } from '@/lib/regions/portal-thresholds'
import { latestOrgFeed } from '@/lib/notifications/org-notifications'
import { ThisWeekBlock } from '@/components/org-feed/ThisWeekBlock'
import { EnoughDataNote, FirstCheckinsLine } from '@/components/workforce/EnoughData'
import { grantProgramFor } from '@/lib/workforce/grant-config'
import { homeLayoutFor } from '@/lib/workforce/grant-home'
import { GrantHome } from './screens-grant-home'

type Props = { ctx: WorkspaceContext; searchParams: { q?: string; company?: string; step?: string; notice?: string; response?: string }; base: string }

const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '—')
const pct = (x: number | null) => (x === null ? 'Too early' : `${Math.round(x * 100)}%`)
function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-3 py-2 text-left font-medium">{children}</th>
}

const periodDay = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '')
const periodLabel = (p: string) => {
  const m = /^(\d{4})-(\d{2})$/.exec(p)
  return m ? `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${m[1]}` : p
}

type Notice = Awaited<ReturnType<typeof regionNotices>>[number]
type Verb = { verb: string; line: string; tab: string; demoOnly?: boolean; from?: 'execed' | 'workforce' }
const VERBS: Verb[] = [
  { verb: 'Attract', line: 'Bring people here for the job, with benefits and proof of a move.', tab: 'attract', demoOnly: true },
  { verb: 'Retrain', line: 'Colleges and partners that move people into growing roles.', tab: 'education/learning', demoOnly: true },
  { verb: 'Support', line: 'A plan for every layoff, from the first day.', tab: 'layoffs' },
  { verb: 'Train', line: 'Programs, cohorts and who is enrolled.', tab: 'education/programs', from: 'execed' },
  { verb: 'Fund', line: 'Grants and funding, with the partners to bring in.', tab: 'workforce-hub/opportunities', demoOnly: true },
  { verb: 'Understand', line: 'Jobs, skills, pay and unemployment in your region.', tab: 'region' },
  { verb: 'Coordinate', line: 'Employers, colleges and the public system in one picture.', tab: 'companies' },
]

// Where the region's main city places in our monthly rankings, the newest month (blueprint: "Best-of rankings and awards").
// One shared, cached read of the city's award bucket and the ranking index; nothing when the city has no top-25 placing.
async function HomeRankings({ enabledFeatures }: { enabledFeatures: unknown }) {
  const local = readLocal(enabledFeatures)
  if (!local) return null
  const [awards, index] = await Promise.all([getAwards(cityAwardKeys(local.anchorCity, local.anchorState)).catch(() => []), readRankingIndex().catch(() => [])])
  const months = groupByMonth(viewAwards(awards, index))
  const latest = months[0]
  if (!latest) return null
  return (
    <section aria-labelledby="home-ranks" className="space-y-2 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="home-ranks" className="text-base font-semibold">
          Where {local.anchorCity} ranks
        </h2>
        <p className="text-xs text-muted-foreground">{latest.month}, NextChapter rankings of U.S. cities</p>
      </div>
      <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {latest.items.slice(0, 6).map((a) => (
          <li key={a.slug} className="flex items-baseline gap-2">
            <span className="inline-flex min-w-[2.5rem] shrink-0 justify-center rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">#{a.rank}</span>
            <a href={a.href} target="_blank" rel="noreferrer" className="hover:underline">
              {a.title}
            </a>
            <span className="text-xs text-muted-foreground">of {a.places}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export async function HubHome({ ctx, base }: Props) {
  const slug = ctx.institution.slug
  const id = ctx.institution.id
  const now = new Date()
  const redZoneCutoff = new Date(now.getTime() - 26 * 7 * 86_400_000)
  const [d, inst, notices, requests, redZone, dueFunding, claimsWaiting, employerJobsWaiting, relatedCount, feed, helpRequests] = await Promise.all([
    hubDashboard(id),
    prisma.institution.findUniqueOrThrow({ where: { id }, select: { profile: true, enabledFeatures: true } }),
    regionNotices(id).catch(() => [] as Notice[]),
    seatRequests(id),
    // In the group for 26 weeks or more without landing. Counts only.
    prisma.institutionMember.count({ where: { institutionId: id, candidate: { journey: 'LAID_OFF', journeyStage: { not: 'LANDED' }, journeyChangedAt: { lte: redZoneCutoff } } } }),
    // Funding still being considered or drafted with a deadline in the next three weeks.
    prisma.fundingApplication.findMany({ where: { institutionId: id, status: { in: ['CONSIDERING', 'DRAFTING'] }, dueDate: { lte: new Date(now.getTime() + 21 * 86_400_000) } }, orderBy: { dueDate: 'asc' }, take: 3, select: { name: true, funder: true, status: true, dueDate: true } }).catch(() => []),
    prisma.ecosystemPartner.count({ where: { institutionId: id, status: 'CLAIMED' } }).catch(() => 0),
    prisma.exclusiveJobPosting.count({ where: { status: 'org_pending', archivedAt: null, OR: [{ institutionScopeId: id }, { postedThroughInstitutionId: id }] } }).catch(() => 0),
    // Organizations this one has linked (each link is an invitation to claim a free page).
    prisma.ecosystemPartner.count({ where: { institutionId: id, crmOrganizationId: { not: null } } }).catch(() => 0),
    // "This week": the newest five feed items (one indexed read of five narrow rows); the full feed stays at What's happening.
    latestOrgFeed(id, orgBasePath(slug, ctx.institution.orgType), 5),
    // People who asked for help when they joined through a link (src/lib/workforce/help-request.ts), not yet matched. One indexed count.
    prisma.relocatorHandoff.count({ where: { institutionId: id, status: 'NEW', source: 'CAMPAIGN' } }).catch(() => 0),
  ])
  // Until the first link, the first thing to do is choose who to invite. Cached for 30 minutes and shared with the Your network screen.
  const suggestions = relatedCount === 0 ? await suggestRelated(id).catch(() => []) : []
  const profile = inst.profile as { heroImageUrl?: string; heroCredit?: string; heroSourceUrl?: string; tagline?: string; region?: { name?: string; unemployment?: { area: string; rate: number; period: string; laborForce?: number | null }[] } } | null
  const demo = (inst.enabledFeatures as { demo?: { preparedFor?: string | null } } | null)?.demo
  const un = profile?.region?.unemployment?.[0]
  const activation = d.participants ? Math.round((d.joined / d.participants) * 100) : null
  const unansweredList = notices.filter((n) => !n.responseId)
  const unanswered = unansweredList.length
  // The action names the biggest layoff waiting, so the button says what it is for.
  const biggest = [...unansweredList].sort((a, b) => (b.employees ?? 0) - (a.employees ?? 0))[0]
  const isDemo = ctx.institution.isDemo
  // Funding and public pages (Workforce Hub), partners (Partner Hub) and training (Education Hub) sit beside Talent Hub
  // (owner, 2026-11-18): their pages are siblings of this base.
  const sib = (path: string) => base.replace(/\/hub$/, `/${path}`)
  const needs: { label: string; detail: string; href: string; cta: string }[] = []
  if (unanswered > 0) needs.push({ label: `${unanswered} layoff${unanswered === 1 ? '' : 's'} filed in your region with no response yet`, detail: 'Real filings from the last 120 days.', href: `${base}/layoffs`, cta: biggest ? `Plan the response to ${biggest.employer.length > 40 ? 'the biggest layoff' : `the ${biggest.employer} layoff`}` : 'Plan the response' })
  if (isDemo && helpRequests === 0) needs.push({ label: 'Sample: 2 people asked for help moving here', detail: 'Sample data. On your own portal, people who join through your campaign links and tick “Let you see my name and follow up with me” show here.', href: `${base}/relocators`, cta: 'Help them' })
  if (helpRequests > 0) needs.push({ label: `${helpRequests} ${helpRequests === 1 ? 'person' : 'people'} asked for help moving here`, detail: 'They joined through your links and chose to share their name. Match them to open jobs.', href: `${base}/relocators`, cta: helpRequests === 1 ? 'Help them' : 'Help them now' })
  if (requests.length > 0) needs.push({ label: `${requests.length} seat request${requests.length === 1 ? '' : 's'} from member companies waiting`, detail: 'A company asked for free access for its people.', href: `${base}/layoffs`, cta: 'Answer the request' })
  if (redZone > 0) needs.push({ label: `${small(redZone)} people out of work 26 weeks or more`, detail: 'The longest searches, where outreach matters most.', href: `${base}/participants`, cta: 'See who' })
  if (claimsWaiting > 0) needs.push({ label: `${claimsWaiting} organization${claimsWaiting === 1 ? '' : 's'} asked to join your talent network`, detail: 'Check who they are, then confirm or decline.', href: sib('partner-hub/ecosystem'), cta: 'Review requests' })
  if (employerJobsWaiting > 0) needs.push({ label: `${employerJobsWaiting} job${employerJobsWaiting === 1 ? '' : 's'} from employers waiting for your review`, detail: 'Employers you approved posted these. Approve or decline each.', href: `${base}/employerjobs`, cta: 'Review jobs' })
  if (suggestions.length > 0) {
    const invite = { label: 'Invite the people you work with', detail: suggestionLine(suggestions.length), href: sib('partner-hub/network'), cta: 'Choose who to invite' }
    // On a real organization it is the first thing to do; a demo keeps its own story and lists it last.
    if (isDemo) needs.push(invite)
    else needs.unshift(invite)
  }
  for (const f of dueFunding) needs.push({ label: `${f.name}: due ${periodDay(f.dueDate)}`, detail: `${f.status === 'DRAFTING' ? 'Drafting' : 'Considering'}${f.funder ? ` · ${f.funder}` : ''}`, href: sib('workforce-hub/applications'), cta: 'Open application' })
  if (isDemo && dueFunding.length === 0) needs.push({ label: `Governor’s Reserve Fund: next deadline ${nextReserveDeadline(now)}`, detail: 'Monthly, first Wednesday. Check fit and partners.', href: sib('workforce-hub/opportunities'), cta: 'See funding' })
  const verbs = VERBS.filter((v) => (!v.demoOnly || isDemo) && (!v.from || ctx.workspaces.includes(v.from)))
  // The portal Home pattern (src/components/partners/PortalHome.tsx): one line and one primary action, what needs you, three
  // numbers with their sources, the region's layoffs as a dense table. The region picture stays visible under the action
  // (owner decision, 2026-11-17); the seven verbs, the brief and the full participation tiles sit under "More". Same reads
  // as before: no new query.
  // The primary action is the top item's own action; the item stays in the list with its reason.
  const primary = needs[0]
  const items: NeedsItem[] = needs.map((n) => ({ key: n.cta.toLowerCase().replace(/\W+/g, '_'), title: n.label, why: n.detail, href: n.href, action: n.cta }))
  const action = primary ? { href: primary.href, label: primary.cta } : { href: `${base}/participants`, label: 'See your people' }
  // The standing setup to-do list (owner, 2026-12-21): one compact card at the top, for an admin, and read-only on a demo.
  const setupLive = ctx.tokens.has('INSTITUTION_ADMIN') && !ctx.readOnly && !isDemo
  const setupCard = setupLive || isDemo ? await setupTodosCard(id) : null
  const inviteCard = !ctx.tokens.has('INSTITUTION_ADMIN') ? <InviteSetupCard ctx={ctx} where="hub" /> : null
  const setupTodos = setupCard && (setupCard.open.length > 0 || setupCard.events.length > 0) ? (
    <SetupTodos
      orgId={id}
      todos={setupCard.open}
      events={setupCard.events}
      dismissed={setupCard.dismissed}
      progress={setupCard.progress}
      demo={isDemo}
      limit={3}
      actions={setupLive ? { send: sendSetupDraft.bind(null, slug), done: markTodoDone.bind(null, slug), dismiss: setTodoDismissed.bind(null, slug) } : null}
    />
  ) : null
  const intro = (
    <>
      {demo?.preparedFor && (
        <p className="text-sm text-muted-foreground">
          Prepared for <span className="font-medium text-foreground">{demo.preparedFor}</span>, {ctx.institution.name}. Sample people and companies; regional data is real.
        </p>
      )}
      <p className="text-base text-muted-foreground">
        {needs.length === 0 ? 'Nothing needs you this week.' : `${needs.length} ${needs.length === 1 ? 'thing needs' : 'things need'} you this week.`}{' '}
        {d.participants > 0 && `${d.participants.toLocaleString()} people helped, ${small(d.landed)} landed.`}
      </p>
    </>
  )
  // The organization's region picture stays on the Home (owner decision, 2026-11-17), under the primary action.
  const hero = (
    <OrgHomeHero
      name={ctx.institution.name}
      line={profile?.region?.name ?? ctx.institution.name}
      tagline={profile?.tagline ?? null}
      imageUrl={profile?.heroImageUrl ?? null}
      credit={profile?.heroCredit ?? null}
      creditUrl={profile?.heroSourceUrl ?? null}
      edit={{ brandingHref: sib('workforce-hub/branding'), regionHref: `${base}/local`, readOnly: ctx.readOnly }}
      stats={[
        { label: un ? `Unemployment, ${un.area}` : 'Unemployment', value: un ? `${un.rate}%` : '—', note: un ? `${periodLabel(un.period)}, U.S. Bureau of Labor Statistics` : 'Set your region to show it' },
        { label: 'Labor force', value: un?.laborForce ? un.laborForce.toLocaleString() : '—', note: un?.laborForce ? un.area : undefined },
        { label: 'Member companies', value: String(d.companies), note: `${d.layoffs} layoff${d.layoffs === 1 ? '' : 's'} with seats` },
      ]}
    />
  )
  const rankings = <HomeRankings enabledFeatures={inst.enabledFeatures} />
  const thisWeek = <ThisWeekBlock institutionId={id} items={feed} feedHref={`${base}/happening`} now={now.getTime()} />
  const numbers = (
    <div className="space-y-2">
      <PortalNumbers
        items={[
          { value: d.participants.toLocaleString(), label: 'People helped', source: activation === null ? 'Signed up through your pages and partners' : `${activation}% have joined NextChapter`, highlight: true },
          { value: small(d.landed), label: 'Landed new roles', source: 'Of people who share their outcome' },
          { value: pct(d.kept), label: `Kept in ${d.local?.label ?? 'region'}`, source: d.local ? 'Local or remote, of hires with a known place' : 'Set your region to count who stays' },
        ]}
      />
      <p className="max-w-2xl text-xs text-muted-foreground">Counts only. Where someone is in their search shows only for people who chose to share it, and any group under five shows as &lt;5.</p>
    </div>
  )
  const layoffTable = (
    <PortalTable
      title="Layoffs in your region"
      link={{ href: `${base}/layoffs`, label: 'See all layoffs' }}
      columns={['Employer', 'Jobs', 'Filed', 'Where', 'Response']}
      rows={notices.slice(0, 6).map((n) => ({
        key: n.id,
        cells: [n.employer, n.employees ? n.employees.toLocaleString() : '—', periodDay(n.noticeDate), [n.county, n.state].filter(Boolean).join(', ') || '—', n.responseId ? 'Response planned' : 'Not started'],
      }))}
      empty={un ? 'No layoff filings in your region in the last 120 days.' : 'Set your region to see layoff filings there.'}
    />
  )
  const regionNote = !d.local ? (
    <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
      Set your region in <Link href={`/i/${slug}/settings/region`} className="font-medium text-primary hover:underline">Kept in region</Link> so local jobs rank first for your participants and we can count who stays.
    </p>
  ) : null
  const moreInner = (
    <>
      <section aria-labelledby="verbs-h" className="space-y-3">
        <h3 id="verbs-h" className="font-semibold text-ink">
          What your team does
        </h3>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {verbs.map((v) => (
            <li key={v.verb}>
              <Link href={v.tab.includes('/') ? sib(v.tab) : `${base}/${v.tab}`} className="block h-full rounded-lg border border-border p-4 transition-colors hover:border-[var(--portal,var(--ink))]">
                <p className="font-semibold text-[color:var(--accent-text,var(--primary))]">{v.verb}</p>
                <p className="mt-1 text-sm text-muted-foreground">{v.line}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <BriefCard institutionId={id} agent="workforce_dev" />
      <section aria-labelledby="part-h" className="space-y-3">
        <h3 id="part-h" className="font-semibold text-ink">
          Participation
        </h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Joined NextChapter" value={small(d.joined)} note={activation === null ? undefined : `${activation}% activation`} />
          <StatTile label="Active this week" value={small(d.activeThisWeek)} />
          <StatTile label="Applying or interviewing" value={small(d.searching)} note={`${small(d.interviewing)} interviewing`} />
          <StatTile label="Seats used" value={`${d.seats.used.toLocaleString()} of ${d.seats.pool.toLocaleString()}`} />
        </div>
      </section>
    </>
  )

  // An organization that runs a state grant (One Louisville first) gets the grant Home: grant progress, what needs you and the next
  // state report. Everything else this Home shows moves under its "More", in the same order. Other organizations keep this Home.
  const grantCfg = grantProgramFor({ slug, orgType: ctx.institution.orgType, enabledFeatures: inst.enabledFeatures })
  if (grantCfg && homeLayoutFor(grantCfg) === 'grant') {
    return (
      <GrantHome
        ctx={ctx}
        cfg={grantCfg}
        needs={items}
        now={now}
        intro={intro}
        more={<>{inviteCard}{setupTodos}{hero}{rankings}{thisWeek}{numbers}{layoffTable}{regionNote}{moreInner}</>}
      />
    )
  }

  return (
    <div className="space-y-8">
      {/* An invited colleague's own short setup (invite-setup.ts); an administrator gets the program builder's to-dos instead. */}
      {inviteCard}
      {/* The to-do list sits on Home and is hidden when there is nothing left to do (dismissed items alone do not bring it back). */}
      {setupTodos}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-2xl space-y-1">{intro}</div>
        <PortalHomeLink
          href={action.href}
          portal="workforce"
          item="primary_action"
          className="nc-action inline-flex h-11 shrink-0 items-center rounded-lg px-5 text-sm font-semibold shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {action.label}
        </PortalHomeLink>
      </div>

      {hero}

      {rankings}

      <PortalNeeds portal="workforce" items={items} empty="Nothing needs you this week." />

      {thisWeek}

      {numbers}

      {layoffTable}

      {regionNote}

      <PortalHomeMore label="More: your team's work and participation">{moreInner}</PortalHomeMore>
    </div>
  )
}

export async function HubCompanies({ ctx, searchParams }: Props & { searchParams: { edit?: string } }) {
  const [rows, contacts, requests] = await Promise.all([memberCompanies(ctx.institution.id), companyContacts(ctx.institution.id), openCompanyRequests(ctx.institution.id)])
  const slug = ctx.institution.slug
  const companyName = new Map(rows.map((c) => [c.id, c.name]))
  // ?edit=<member company>: its public profile editor, above the list.
  const editing = !ctx.readOnly && searchParams?.edit ? rows.find((c) => c.id === searchParams.edit) : undefined
  return (
    <div className="space-y-6">
      {editing && <MemberProfileEditor slug={slug} as="org" member={{ id: editing.id, name: editing.name }} orgName={ctx.institution.programBrandName ?? ctx.institution.name} />}
      {requests.length > 0 && (
        <section aria-labelledby="company-requests" className="space-y-2">
          <h2 id="company-requests" className="text-base font-semibold">
            Requests from member companies
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="space-y-0.5">
                  <p className="font-medium">
                    {r.memberCompany.name} · {REQUEST_KIND_LABELS[r.kind] ?? r.kind}: {r.topic}
                  </p>
                  <p className="text-muted-foreground">
                    {r.kind === 'TRAINING'
                      ? r.people
                        ? `${r.people.toLocaleString()} people`
                        : 'Number of people not given'
                      : r.offers.map(offerLabel).join(', ') + (r.matchAmount ? ` · $${r.matchAmount.toLocaleString()} match` : '') + (r.people ? ` · ${r.people.toLocaleString()} spots` : '')}
                    {` · sent ${r.createdAt.toLocaleDateString('en-US', { timeZone: 'UTC' })}`}
                  </p>
                  {r.note && <p className="text-xs text-muted-foreground">“{r.note}”</p>}
                </div>
                {!ctx.readOnly && <CompanyRequestAnswer slug={slug} id={r.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!ctx.readOnly && (
        <details className="rounded-lg border border-border bg-card p-4" open={rows.length === 0}>
          <summary className="cursor-pointer text-sm font-medium text-primary">Add a member company</summary>
          <div className="pt-3">
            <MemberCompanyForm slug={slug} />
          </div>
        </details>
      )}
      {rows.length === 0 ? (
        <EmptyState icon={Building2} title="No member companies yet" description="Add the companies you serve. When one has a layoff, you give its people seats from your pool." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <Th>Company</Th>
                <Th>Where</Th>
                <Th>Participants</Th>
                <Th>Joined</Th>
                <Th>Layoffs</Th>
                <Th>Hiring</Th>
                <Th>Portal access</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <td className="min-w-40 px-3 py-2">
                    <span className="font-medium">{c.name}</span>
                    {c.industry && <span className="block text-xs text-muted-foreground">{c.industry}</span>}
                    {!ctx.readOnly && (
                      <Link href={`/i/${slug}/employers/members?edit=${c.id}`} className="block text-xs font-medium text-primary hover:underline">
                        Public profile
                      </Link>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{[c.city, c.state].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-3 py-2 tabular-nums">{small(c.participants)}</td>
                  <td className="px-3 py-2 tabular-nums">{small(c.joined)}</td>
                  <td className="px-3 py-2">
                    {c.layoffs.length ? `${c.layoffs.length} · ${c.seatsGiven.toLocaleString()} seats` : '—'}
                    {!ctx.readOnly && (
                      <Link href={`/i/${slug}/employers/layoffs?company=${c.id}`} className="ml-2 text-xs font-medium text-primary hover:underline">
                        Open seats
                      </Link>
                    )}
                  </td>
                  <td className="px-3 py-2">{ctx.readOnly ? (c.hiring ? 'Hiring' : '—') : <HiringToggle slug={slug} companyId={c.id} hiring={c.hiring} />}</td>
                  <td className="px-3 py-2">
                    {c.employerProfileId ? (
                      <span className="text-xs text-emerald-800">Connected</span>
                    ) : ctx.readOnly ? (
                      <span className="text-xs text-muted-foreground">{c.invitedAt ? 'Invited' : '—'}</span>
                    ) : (
                      <MemberAccess slug={slug} companyId={c.id} contactEmail={c.contactEmail} invitedAt={c.invitedAt?.toISOString() ?? null} connected={false} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && (
        <section aria-labelledby="company-people" className="space-y-3">
          <div>
            <h2 id="company-people" className="text-base font-semibold">
              People at member companies
            </h2>
            <p className="text-sm text-muted-foreground">
              Each person sees their part of the company&apos;s view: outplacement, hiring, learning and development, or grants and RFPs. The main contact sees all of it.
            </p>
          </div>
          {contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No one added yet.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
              {contacts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div>
                    <p className="font-medium">{p.email}</p>
                    <p className="text-muted-foreground">
                      {companyName.get(p.memberCompanyId) ?? 'Company'} · {parseContactRoles(p.roles).map((r) => CONTACT_ROLE_LABELS[r]).join(' and ')} ·{' '}
                      {p.acceptedAt ? 'Active' : `Invited ${p.invitedAt.toLocaleDateString('en-US', { timeZone: 'UTC' })}`}
                    </p>
                  </div>
                  {!ctx.readOnly && (
                    <ConfirmActionButton
                      variant="outline"
                      label="Remove"
                      confirm={`Remove ${p.email}? They stop seeing ${companyName.get(p.memberCompanyId) ?? 'the company'}'s view right away.`}
                      confirmLabel="Remove access"
                      run={removeCompanyContactAction.bind(null, slug, p.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {!ctx.readOnly && (
            <details className="rounded-lg border border-border bg-card p-4" open={contacts.length === 0}>
              <summary className="cursor-pointer text-sm font-medium text-primary">Add a person at a member company</summary>
              <div className="pt-3">
                <CompanyContactForm slug={slug} companies={rows.map((c) => ({ id: c.id, name: c.name, connected: !!c.employerProfileId }))} />
              </div>
            </details>
          )}
        </section>
      )}
      <OrgRelocationNetwork ctx={ctx} />
    </div>
  )
}

export async function HubLayoffs({ ctx, searchParams, base }: Props) {
  const slug = ctx.institution.slug
  // One offer's onboarding: invite the employer's list, and who has started (screens-rapid-onboarding.tsx).
  if (searchParams.response) return <RapidOnboardingScreen ctx={ctx} id={searchParams.response} ws="hub" backHref={`${base}/layoffs`} />
  const [rows, companies, notices, seatsLeft, requests] = await Promise.all([
    hubLayoffs(ctx.institution.id),
    prisma.memberCompany.findMany({ where: { institutionId: ctx.institution.id }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    regionNotices(ctx.institution.id).catch(() => []),
    seatPoolLeft(ctx.institution.id),
    seatRequests(ctx.institution.id),
  ])
  const [flow, instRow] = await Promise.all([
    loadFlowData(ctx.institution.id, rows.map((r) => r.id)),
    prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { profile: true, enabledFeatures: true, orgType: true } }),
  ])
  return (
    <div className="space-y-6">
      {requests.length > 0 && (
        <section aria-labelledby="requests" className="space-y-2">
          <h2 id="requests" className="text-base font-semibold">
            Seat requests from member companies
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div>
                  <p className="font-medium">
                    {r.memberCompany?.name ?? 'A member company'} · {(r.seats ?? 0).toLocaleString()} people · asked {day(r.requestedAt)}
                  </p>
                  {r.requestNote && <p className="text-xs text-muted-foreground">“{r.requestNote}”</p>}
                </div>
                {ctx.readOnly ? <span className="text-xs text-muted-foreground">Waiting</span> : <SeatRequestAnswer slug={slug} id={r.id} requested={r.seats ?? 1} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      <LayoffOutreachSection ctx={ctx} notices={notices} focus={searchParams.notice} base={base} />
      {!ctx.readOnly && (
        <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-labelledby="open-seats">
          <h2 id="open-seats" className="text-base font-semibold">
            Give seats for a layoff
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">You get a sign-up page to share with the company&apos;s HR team. Each person who signs up uses one seat and gets NextChapter free.</p>
          <LayoffSeatsForm
            slug={slug}
            companies={companies}
            seatsLeft={seatsLeft}
            defaultCompanyId={searchParams.company}
            defaultNoticeId={searchParams.notice}
            notices={notices.map((n) => ({ id: n.id, label: `${n.employer} · ${n.county ?? n.state} · ${n.employees ?? '?'} workers · ${day(n.noticeDate)}` }))}
          />
        </section>
      )}
      {rows.length === 0 ? (
        <EmptyState icon={Users} title="No layoffs with seats yet" description="When a member company has a layoff, give its people seats here." />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((r) => (
            <li key={r.id} className="p-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-medium">{r.memberCompany?.name ?? r.employerName}</p>
                <p className="text-muted-foreground">
                  {r._count.participants.toLocaleString()} of {(r.seats ?? 0).toLocaleString()} seats claimed · opened {day(r.createdAt)}
                  {r.warnNotice ? ` · Layoff notice: ${r.warnNotice.employees ?? '?'} workers` : ''}
                </p>
                <span className="flex flex-wrap gap-3">
                  <Link href={`${base}/layoffs?response=${r.id}`} className="text-xs font-medium text-primary hover:underline">
                    Onboard people and see who has started
                  </Link>
                  <Link href={`/i/${slug}/rapid/${r.id}`} target="_blank" className="text-xs font-medium text-primary hover:underline">
                    Sign-up page{r.isActive ? '' : ' (closed)'}
                  </Link>
                </span>
              </div>
              {!ctx.readOnly && <LayoffOpenToggle slug={slug} id={r.id} isActive={r.isActive} />}
              </div>
              <ResponseFlow ctx={ctx} responseId={r.id} done={flow.done.get(r.id) ?? new Set()} funding={flow.funding} fundingId={r.fundingApplicationId} />
            </li>
          ))}
        </ul>
      )}
      <ExchangeTotalsNote ctx={ctx} />
      {instRow && <ClaimsNextToLayoffs inst={instRow} />}
    </div>
  )
}

function SplitTiles({ s }: { s: LocalSplit }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="In the region" value={small(s.local)} />
      <StatTile label="Remote (still living here)" value={small(s.remote)} />
      <StatTile label="Moved or took a job elsewhere" value={small(s.elsewhere)} />
      <StatTile label="Place not given" value={small(s.unknown)} />
    </div>
  )
}

// Your region: a city and the miles around it. On Kept in region, and alone in Settings › Your region for an organization with
// Retention switched off (owner, 2026-12-22), so every organization can set it.
function RegionDefinition({ ctx, settings }: { ctx: Props['ctx']; settings: Awaited<ReturnType<typeof keptInRegion>>['settings'] }) {
  const k = { settings }
  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-labelledby="region-def">
      <h2 id="region-def" className="text-base font-semibold">
        Your region
      </h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        A city and the miles around it, across state lines. Jobs inside it rank first for your participants, and a hire inside it, or a remote job, counts as kept.
      </p>
      {ctx.readOnly ? (
        <p className="text-sm">{k.settings ? `${k.settings.radiusMiles} miles around ${k.settings.anchorCity}, ${k.settings.anchorState}` : 'Not set yet.'}</p>
      ) : (
        <LocalAreaForm slug={ctx.institution.slug} value={k.settings} />
      )}
    </section>
  )
}

export async function HubRegionSetting({ ctx }: Props) {
  const k = await keptInRegion(ctx.institution.id)
  return <RegionDefinition ctx={ctx} settings={k.settings} />
}

export async function HubLocal({ ctx }: Props) {
  const k = await keptInRegion(ctx.institution.id)
  const keptGate = gate(checkinsEnough(k.split.total), ctx.institution.isDemo)
  const known = k.split.local + k.split.remote + k.split.elsewhere
  const kept = known >= 5 ? Math.round(((k.split.local + k.split.remote) / known) * 100) : null
  return (
    <div className="space-y-6">
      <RegionDefinition ctx={ctx} settings={k.settings} />
      {/* Kept in region shows once 10 hires with a place are reported (portal-thresholds.ts); a demo shows everything. */}
      {!gateOpen(keptGate) ? (
        <FirstCheckinsLine lead="Kept in region shows once 10 people report where their new job is." />
      ) : (
        <>
          {keptGate === 'demo' && <EnoughDataNote />}
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">Kept in {k.settings?.label ?? 'the region'}</p>
            <p className="text-3xl font-semibold tabular-nums">{kept === null ? 'Too early' : `${kept}%`}</p>
            <p className="text-sm text-muted-foreground">
              {small(k.split.local + k.split.remote)} of {small(known)} hires with a known place
            </p>
          </div>
          <SplitTiles s={k.split} />
          <section className="space-y-2" aria-labelledby="by-company">
            <h2 id="by-company" className="text-base font-semibold">
              By company
            </h2>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <Th>Laid off from</Th>
                    <Th>Hires</Th>
                    <Th>In the region</Th>
                    <Th>Remote</Th>
                    <Th>Elsewhere</Th>
                  </tr>
                </thead>
                <tbody>
                  {k.companies.map((c) => (
                    <tr key={c.name} className="border-t border-border">
                      <td className="px-3 py-2">{c.name}</td>
                      <td className="px-3 py-2 tabular-nums">{small(c.split.total)}</td>
                      <td className="px-3 py-2 tabular-nums">{c.split.total < 5 ? '—' : small(c.split.local)}</td>
                      <td className="px-3 py-2 tabular-nums">{c.split.total < 5 ? '—' : small(c.split.remote)}</td>
                      <td className="px-3 py-2 tabular-nums">{c.split.total < 5 ? '—' : small(c.split.elsewhere)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {k.cities.length > 0 && (
            <section className="space-y-2" aria-labelledby="cities">
              <h2 id="cities" className="text-base font-semibold">
                Where people landed
              </h2>
              <ul className="flex flex-wrap gap-2 text-sm">
                {k.cities.map(([c, n]) => (
                  <li key={c} className="rounded-full border border-border px-3 py-1">
                    {c} · {n}
                  </li>
                ))}
              </ul>
              {k.hiddenCities > 0 && <p className="text-xs text-muted-foreground">Cities with fewer than five hires aren&apos;t listed.</p>}
            </section>
          )}
        </>
      )}
    </div>
  )
}

// Active seats held by someone other than the portal's administrator (a new portal starts with the claimant's own seat).
// NextChapter support viewing a portal holds no seat in it, so there the founding administrator's seat is left out instead.
async function otherStaffSeats(ctx: WorkspaceContext): Promise<number> {
  const institutionId = ctx.institution.id
  const foundingAdmin = ctx.staffUsers.length
    ? null
    : await prisma.institutionUser.findFirst({ where: { institutionId, role: 'INSTITUTION_ADMIN', revokedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  return prisma.institutionUser.count({ where: teamSeatWhere({ institutionId, userId: ctx.userId, email: ctx.email, viewerSeats: ctx.staffUsers.length, foundingAdminId: foundingAdmin?.id ?? null }) })
}

// Admin › Overview for a workforce customer: first-login setup one step at a time (SetupSequence), then its launch checklist and
// license. While setup is under way the checklist folds below it; once every setup step is done or skipped the checklist is open.
export async function WorkforceOverview({ ctx, searchParams }: Props) {
  const id = ctx.institution.id
  const base = `/i/${ctx.institution.slug}`
  const [inst, companies, layoffs, staff, people, keys, partnersInvited, partnersJoined] = await Promise.all([
    prisma.institution.findUniqueOrThrow({ where: { id }, select: { name: true, programBrandName: true, slug: true, orgType: true, includedSeats: true, licenseStartAt: true, licenseEndAt: true, enabledFeatures: true, profile: true, logoUrl: true, accentColor: true } }),
    prisma.memberCompany.count({ where: { institutionId: id } }),
    prisma.rapidResponse.count({ where: { institutionId: id, memberCompanyId: { not: null } } }),
    otherStaffSeats(ctx),
    prisma.institutionMember.count({ where: { institutionId: id, affiliation: 'PARTICIPANT' } }),
    prisma.orgApiKey.count({ where: { orgKind: 'institution', orgId: id, revokedAt: null } }),
    prisma.ecosystemPartner.count({ where: { institutionId: id, isSampleData: false, status: { not: 'UNINVITED' } } }),
    prisma.ecosystemPartner.count({ where: { institutionId: id, isSampleData: false, status: 'CONFIRMED' } }),
  ])
  const ef = (inst.enabledFeatures ?? {}) as { local?: unknown; services?: unknown; trackedMarkets?: unknown }
  const tracked = trackedMarketCodes(inst.enabledFeatures, inst.orgType)
  const staffRoles = institutionEntitlements({ plan: ctx.institution.plan }).staffRoles
  const canSetUp = ctx.tokens.has('INSTITUTION_ADMIN') && !ctx.readOnly
  const isDemo = ctx.institution.isDemo
  // The program builder (setup steps, modules, the standing to-do list): for an admin, and on a demo for anyone (read-only).
  const builder = canSetUp || isDemo
    ? await loadProgramBuilder({
        institutionId: id,
        slug: ctx.institution.slug,
        base: orgBasePath(ctx.institution.slug, ctx.institution.orgType),
        isDemo,
        canEdit: canSetUp,
        facts: { otherStaff: staff, staffRoles, partnersInvited, partnersJoined, memberCompanies: companies },
        requestedStep: searchParams.step,
      }).then(async (b) => ({ ...b, events: await eventTodos(id) })).catch((err) => { console.error('program builder failed to load:', err); return null })
    : null
  const slug = ctx.institution.slug
  const steps = [
    { done: !!ef.local, label: 'Set your region', detail: 'A city and the miles around it. Local jobs rank first, and hires there count as kept.', href: `${base}/settings/region` },
    { done: tracked.length > 0, label: 'Pick the markets you track', detail: tracked.length ? `${tracked.length} market${tracked.length === 1 ? '' : 's'}.` : 'The metros you recruit from or compete with.', href: `${base}/admin?step=markets` },
    { done: companies > 0, label: 'Add member companies', detail: companies ? `${companies} on your list.` : 'The companies you serve.', href: `${base}/admin?step=partners` },
    { done: partnersInvited > 0, label: 'Invite your partners', detail: partnersInvited ? `${partnersInvited} invited, ${partnersJoined} joined.` : 'Counties, colleges, chambers and economic development partners.', href: `${base}/admin?step=partners` },
    { done: layoffs > 0, label: 'Give seats for a layoff', detail: 'A sign-up page for a member company’s people.', href: `${base}/employers/layoffs` },
    { done: !!ef.services, label: 'Choose your services', detail: 'Switch on what you offer; each becomes a card for job seekers.', href: `${base}/admin/services` },
    teamStep({ otherStaff: staff, staffRoles, base }),
    { done: people > 0 || keys > 0, label: 'Load or connect your participants', detail: people ? `${people.toLocaleString()} participants.` : 'Upload a spreadsheet or connect your system.', href: `${base}/admin/roster` },
  ]
  const live = canSetUp && !isDemo
  const sequence = builder ? (
    <SetupSequence
      key={searchParams.step ?? 'resume'}
      data={builder}
      staffRoles={staffRoles}
      requested={!!searchParams.step}
      hrefs={{ region: `${base}/settings/region`, plan: planChangeMailto('staffRoles', slug), mfa: `/i/mfa?next=${encodeURIComponent(`/i/${slug}/admin`)}`, home: `${base}/hub` }}
      mfa={{ required: !!ctx.staffMfaRequired, selfVerified: live ? (await getSessionAal('org')) === 'aal2' : false }}
      actions={live ? {
        skip: skipSetupStep.bind(null, slug),
        saveOrg: saveOrgStep.bind(null, slug),
        saveRegion: saveRegionStep.bind(null, slug),
        saveMarkets: saveMarkets.bind(null, slug),
        saveIndustries: saveTrackedIndustries.bind(null, slug),
        saveCampaigns: saveCampaignStep.bind(null, slug),
        startCampaign: startCampaign.bind(null, slug),
        saveRules: saveRulesStep.bind(null, slug),
        start: startProgram.bind(null, slug),
        keepDraft: saveSetupDraft.bind(null, slug),
        mfa: setStaffMfaRequired.bind(null, slug),
        todos: { send: sendSetupDraft.bind(null, slug), done: markTodoDone.bind(null, slug), dismiss: setTodoDismissed.bind(null, slug) },
      } : null}
    />
  ) : null
  const done = steps.filter((s) => s.done).length
  const facts: [string, string][] = [
    ['Name', inst.name],
    ['Program name', inst.programBrandName ?? '—'],
    ['Kind of organization', ({ WORKFORCE_BOARD: 'Workforce board', ECONOMIC_DEVELOPMENT: 'Economic development', CHAMBER: 'Chamber of commerce', COMMUNITY_ORG: 'Community organization', COLLEGE: 'College' } as const)[inst.orgType]],
    ['Portal address', `/i/${inst.slug}`],
    ['Seat pool', inst.includedSeats.toLocaleString()],
    ['License', [inst.licenseStartAt, inst.licenseEndAt].filter(Boolean).map((d) => day(d as Date)).join(' – ') || '—'],
  ]
  return (
    <div className="space-y-6">
      {sequence}
      <details open={!sequence} className="group space-y-3">
        <summary className="cursor-pointer list-none text-base font-semibold">
          <span id="wf-launch">Launch checklist · {done} of {steps.length}</span>
          {sequence && <span className="ml-2 text-sm font-normal text-muted-foreground group-open:hidden">Show all steps</span>}
        </summary>
        <ol className="divide-y divide-border rounded-lg border border-border bg-card">
          {steps.map((st) => (
            <li key={st.label} className="flex items-start gap-3 px-4 py-3">
              <span aria-label={st.done ? 'Done' : 'To do'} className={st.done ? 'text-emerald-700' : 'text-muted-foreground'}>
                {st.done ? '✓' : '○'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{st.label}</p>
                <p className="text-xs text-muted-foreground">{st.detail}</p>
              </div>
              {!st.done && (
                <Link href={st.href} className="text-sm font-medium text-primary hover:underline">
                  Do this
                </Link>
              )}
            </li>
          ))}
        </ol>
      </details>
      {inst.orgType === 'ECONOMIC_DEVELOPMENT' && !ctx.units?.length && (
        <WeeklyEmailCard slug={inst.slug} orgId={id} on={weeklyEmailOn(inst.enabledFeatures)} canEdit={ctx.tokens.has('INSTITUTION_ADMIN') && !ctx.readOnly} />
      )}
      <dl className="grid gap-x-6 gap-y-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-sm font-medium break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
