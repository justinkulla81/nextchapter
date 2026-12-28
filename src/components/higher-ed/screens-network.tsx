// Release 4 screens (HE-09, HE-11, HE-13): the alumni network and employers.
// Candidate: Mentors, Alumni jobs, intro requests. Alumni Relations: Mentors.
// Career Services: Employers. Employer: Shared Dossiers with intro
// requests, and their page and roles.

import { after } from 'next/server'
import { recordDossierViews } from '@/lib/regions/apply-confirm-server'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { Briefcase, Building2, Star, Users } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { listEmployerDossiers } from '@/lib/higher-ed/views'
import { alumniAtCompanies, countMentorInvitable } from '@/lib/higher-ed/mentor-network'
import { MentorStatsScreen } from './MentorStatsScreen'
import { EmployerCapstones } from './screens-programs'
import { employerRoleStatusLabel } from '@/lib/workforce/employer-jobs'
import { publicJobsDefault } from '@/lib/workforce/public-org-jobs'
import { orgBasePath, orgKindOf } from '@/lib/higher-ed/workspaces'
import { collegeJobs, employerProfileFor, employerRoles, introStatusFor, listCollegeEmployers, pendingIntros } from '@/lib/higher-ed/employers'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { inviteStudents, sendMentorInvites } from '@/app/i/[slug]/(portal)/network-actions'
import { studentCounts } from '@/lib/higher-ed/students'
import { memberCompanyFor } from '@/lib/workforce/company-portal'
import { EmptyState } from '@/components/ui/empty-state'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { campusJobs } from '@/lib/higher-ed/campus-jobs'
import { StatTile } from './StatTile'
import { ConfirmActionButton } from './ConfirmActionButton'
import { EmployerDecision, EmployerRoleForm, IntroAnswerButtons, IntroAskButton } from './NetworkControls'
import { JobRelocationTagControl } from './RelocationControls'
import { isCommittedMover, moversFirst, settableTagOf, type JobTagRow } from '@/lib/workforce/relocation-network'
import { moveIntentsByMember, tagsForPostings } from '@/lib/workforce/relocation-network-server'
import { TalentExchangeSection } from './screens-member-loops'
import { TalentCountPanel } from '@/components/employer-plans/TalentCountPanel'
import { hiringPlan, planAllows, planFor } from '@/lib/employer/hiring-plans'
import { planOf } from '@/lib/employer/hiring-plan-server'
import { showsDemand, talentCountLine } from '@/lib/employer/talent-count'
import { employerTalentCounts } from '@/lib/employer/talent-count-server'
import { areaLabelFor } from '@/lib/workforce/relocation-network-server'

type Props = { ctx: WorkspaceContext; base: string; searchParams?: { q?: string } }

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const fmt = (d: Date | null | undefined) => (d ? dateFmt.format(new Date(d)) : null)

// ── Candidate › Alumni jobs ─────────────────────────────────────────────────

export async function CandidateJobs({ ctx }: Props) {
  const jobs = await collegeJobs(ctx.institution.id)
  const counts = await alumniAtCompanies(
    ctx.institution.id,
    jobs.map((j) => ({ companyId: j.companyId, normalized: j.normalized })),
  )
  const own = await campusJobs(ctx.institution.id)
  return (
    <div className="space-y-4">
      {own.length > 0 && (
        <section aria-labelledby="work-at" className="space-y-2">
          <h2 id="work-at" className="text-base font-semibold">
            Work at {ctx.institution.name}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">Open jobs at {ctx.institution.name} itself, from its own career site, checked daily.</p>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {own.map((j) => (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                <div>
                  <TrackedLink href={`/jobs/${j.id}`} event="he_campus_job_opened" properties={{ institutionId: ctx.institution.id, jobId: j.id }} className="font-medium text-primary hover:underline">
                    {j.title}
                  </TrackedLink>
                  <p className="text-sm text-muted-foreground">{[j.employer, [j.locationCity, j.locationState].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="max-w-2xl text-sm text-muted-foreground">
        Roles posted only for {ctx.institution.name} alumni. They aren&apos;t on any public job board.
      </p>
      {jobs.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {jobs.map((j) => {
            const n = counts.get(`${j.companyId ?? ''}|${j.normalized}`) ?? 0
            return (
              <li key={j.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="flex items-center gap-2 font-medium">
                    {j.featured && <Star className="size-4 fill-current text-primary" aria-label="Featured employer" />}
                    {j.title}
                  </p>
                  <p className="text-sm text-muted-foreground">{[j.companyName, j.location].filter(Boolean).join(' · ')}</p>
                  {n > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-primary">
                      <Users className="size-3" aria-hidden="true" />
                      {n} {ctx.institution.name} {n === 1 ? 'alum works' : 'alumni work'} here.{' '}
                      {/* Network in: the alumni there who share where they work, each with "Ask for 15 minutes or a referral". */}
                      <TrackedLink
                        href={`/i/${ctx.institution.slug}/candidate/network?q=${encodeURIComponent(j.companyName ?? '')}#intros`}
                        event="he_network_in_clicked"
                        properties={{ institutionId: ctx.institution.id, jobId: j.id, company: j.companyName ?? null, alumni: n }}
                        className="underline"
                      >
                        Network in: ask one for a referral
                      </TrackedLink>
                    </p>
                  )}
                </div>
                <a href={j.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline">
                  View posting
                </a>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState icon={Briefcase} title="No alumni-only roles right now" description="Employers who hire your classmates post here first. Check back, or set up job alerts in NextChapter." />
      )}
    </div>
  )
}

// ── Candidate home: intro requests ──────────────────────────────────────────

export async function IntroRequestsCard({ ctx }: { ctx: WorkspaceContext }) {
  if (!ctx.memberId) return null
  const intros = await pendingIntros(ctx.memberId)
  if (!intros.length) return null
  return (
    <section aria-labelledby="intros" className="space-y-3 rounded-lg border border-primary/40 bg-card p-4">
      <h2 id="intros" className="text-base font-semibold">
        {intros.length === 1 ? 'An employer would like to meet you' : `${intros.length} employers would like to meet you`}
      </h2>
      <ul className="space-y-4">
        {intros.map((i) => (
          <li key={i.id} className="space-y-2">
            <p className="text-sm">
              <span className="font-medium">{i.employerProfile.companyName}</span>{' '}
              {ctx.institution.orgType === 'COLLEGE' ? 'saw the Dossier you share with employers.' : 'is hiring and saw your profile. Say yes and you each see the other’s contact details.'}
              {i.note && <span className="block text-muted-foreground">&ldquo;{i.note}&rdquo;</span>}
            </p>
            {!ctx.readOnly && <IntroAnswerButtons slug={ctx.institution.slug} requestId={i.id} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

// ── Alumni Relations › Mentors ──────────────────────────────────────────────
// The activity counts are MentorStatsScreen's; this adds the invitation.

export async function AlumniMentors(props: Props) {
  const { ctx } = props
  const invitable = await countMentorInvitable(ctx.institution.id)
  const batch = Math.min(invitable, 100)
  return (
    <div className="space-y-6">
      <MentorStatsScreen {...(props as Parameters<typeof MentorStatsScreen>[0])} />
      {!ctx.readOnly && batch > 0 && (ctx.tokens.has('ALUMNI_RELATIONS') || ctx.tokens.has('INSTITUTION_ADMIN')) && (
        <section aria-labelledby="invite" className="space-y-2 rounded-lg border border-border bg-card p-4">
          <h2 id="invite" className="text-base font-semibold">
            Grow the network
          </h2>
          <p className="text-sm text-muted-foreground">
            {invitable.toLocaleString()} alumni five or more years out haven&apos;t been asked in the last six months. The email asks for one or two calls
            a month; they say yes in one click and pick their industries, no account needed.
          </p>
          <ConfirmActionButton
            label={`Invite ${batch} alumni to mentor`}
            confirm={ctx.institution.isDemo ? `Record ${batch} invitations? Nothing is emailed on a demo.` : `Email ${batch} alumni the mentor invitation from ${ctx.institution.name}?`}
            confirmLabel={ctx.institution.isDemo ? 'Record invitations' : 'Send invitations'}
            run={sendMentorInvites.bind(null, ctx.institution.slug)}
          />
        </section>
      )}
    </div>
  )
}

// ── Career Services › Employers ─────────────────────────────────────────────

const EMPLOYER_STATUS: Record<string, string> = { PENDING: 'Waiting for approval', APPROVED: 'Approved', REJECTED: 'Turned down' }

export async function CareerEmployers({ ctx }: Props) {
  const rows = await listCollegeEmployers(ctx.institution.id)
  const canEdit = !ctx.readOnly && ['CAREER_SERVICES', 'EMPLOYER_RELATIONS', 'INSTITUTION_ADMIN'].some((r) => ctx.tokens.has(r as 'CAREER_SERVICES'))
  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Employers who asked to recruit {ctx.institution.name} alumni. Approved employers can post roles only your alumni see and ask to meet alumni who
        share their Dossier. Featured employers&apos; roles pin to the top. Send employers to{' '}
        <Link href={`/i/${ctx.institution.slug}/recruit`} className="text-primary hover:underline" target="_blank">
          /i/{ctx.institution.slug}/recruit
        </Link>{' '}
        to ask.
      </p>
      {rows.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {rows.map((e) => (
            <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <p className="font-medium">{e.employerProfile.companyName}</p>
                <p className="text-xs text-muted-foreground">
                  {[e.employerProfile.companyIndustry, e.employerProfile.contactName, EMPLOYER_STATUS[e.status], `asked ${fmt(e.createdAt)}`].filter(Boolean).join(' · ')}
                  {e.packageTier === 'FEATURED' && e.featuredUntil && ` · featured until ${fmt(e.featuredUntil)}`}
                </p>
              </div>
              {canEdit && (
                <EmployerDecision
                  slug={ctx.institution.slug}
                  id={e.id}
                  status={e.status}
                  tier={e.packageTier}
                  featuredUntil={e.featuredUntil ? e.featuredUntil.toISOString().slice(0, 10) : null}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Building2} title="No employers yet" description="When an employer asks to recruit your alumni, they show up here for approval." />
      )}
    </div>
  )
}

// ── Employer › Shared Dossiers and page ─────────────────────────────────────

export async function EmployerDossiersWithIntros({ ctx }: Props) {
  // A workforce org's member company sees shared Dossiers only while hiring.
  let company: Awaited<ReturnType<typeof memberCompanyFor>> = null
  if (ctx.institution.orgType !== 'COLLEGE') {
    const c = (company = await memberCompanyFor(ctx))
    if (!c?.hiring) {
      return (
        <EmptyState
          icon={Users}
          title="Say you're hiring to see local job seekers"
          description="On Overview, answer “Yes, hiring”. You'll see the profiles people in the program chose to share with hiring companies."
        />
      )
    }
  }
  const workforce = ctx.institution.orgType !== 'COLLEGE'
  // A member employer on Free sees counts only; who the people are unlocks on Hiring (owner decision 2026-12-21, planAllows).
  if (workforce && company) {
    const plan = await planOf(company.id, ctx.institution.isDemo)
    const names = planAllows(plan.plan, 'shared_people')
    if (!names || ctx.institution.isDemo) {
      const employerProfileId = await employerProfileFor(ctx)
      const [counts, areaLabel] = await Promise.all([employerTalentCounts(ctx, employerProfileId), areaLabelFor(ctx.institution.id)])
      const need = hiringPlan(planFor('shared_people'))
      const panel = (
        <TalentCountPanel
          line={talentCountLine(counts, areaLabel)}
          planHref={`${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/employer/plan`}
          companyId={company.id}
          orgId={ctx.institution.id}
          count={counts.matching}
          planLabel={need.label}
          demand={showsDemand(counts)}
          previewNote={ctx.institution.isDemo ? (names ? `Demo preview: an employer on Free sees only this count. On ${hiringPlan(plan.plan).label}, the people are listed below.` : 'Demo preview: this is what an employer on Free sees.') : null}
        />
      )
      if (!names) {
        const exchange = <TalentExchangeSection ctx={ctx} companyId={company.id} employerProfileId={employerProfileId} namedMemberIds={[]} />
        return (
          <div className="space-y-6">
            {exchange}
            {panel}
          </div>
        )
      }
      return <DossierList ctx={ctx} company={company} lead={panel} />
    }
  }
  return <DossierList ctx={ctx} company={company} lead={null} />
}

async function DossierList({ ctx, company, lead }: { ctx: WorkspaceContext; company: Awaited<ReturnType<typeof memberCompanyFor>>; lead: ReactNode }) {
  const [rows, employerProfileId] = await Promise.all([listEmployerDossiers(ctx), employerProfileFor(ctx)])
  const workforce = ctx.institution.orgType !== 'COLLEGE'
  // The talent exchange first: people other member companies laid off, without their names (src/lib/workforce/talent-exchange.ts).
  const exchange = workforce ? (
    <TalentExchangeSection ctx={ctx} companyId={company?.id ?? null} employerProfileId={employerProfileId} namedMemberIds={rows.map((r) => r.memberId)} />
  ) : null
  if (!rows.length) {
    return (
      <div className="space-y-6">
        {lead}
        {exchange}
        <EmptyState icon={Users} title="No shared Dossiers yet" description={workforce ? 'People appear here only after they choose to share their Dossier (their candidate profile) with employers.' : 'Members appear here only after they choose to share their Dossier with employers.'} />
      </div>
    )
  }
  const status = employerProfileId ? await introStatusFor(employerProfileId, rows.map((r) => r.memberId)) : new Map()
  // "Employers viewed your profile this week" in each person's weekly email (src/lib/regions/apply-confirm.ts): one row per employer,
  // person and day, after the page is sent; real employer logins only (no admin, View-as, demo or staff seat).
  if (employerProfileId && !ctx.readOnly) {
    const viewer = { mode: ctx.mode, isNcAdmin: ctx.isNcAdmin, userId: ctx.userId, staffSeats: ctx.staffUsers.length, employerProfileId, institution: { id: ctx.institution.id, isDemo: ctx.institution.isDemo } }
    const ids = rows.map((r) => r.memberId)
    after(() => recordDossierViews(viewer, ids))
  }
  // Movers first, among the people who chose to share their profile only (rows come from the consent view).
  const intents = workforce ? await moveIntentsByMember(ctx.institution.id, rows.map((r) => r.memberId)).catch(() => new Map()) : new Map<string, import('@/lib/workforce/edo-attraction').MoveIntent | null>()
  const ordered = moversFirst(rows, intents)
  return (
    <div className="space-y-4">
      {lead}
      {exchange}
      <p className="max-w-2xl text-sm text-muted-foreground">
        {rows.length.toLocaleString()} {workforce ? `people in ${ctx.institution.programBrandName ?? ctx.institution.name}` : 'members'} chose to share their {workforce ? 'Dossier (their candidate profile)' : 'Dossier'}{' '}
        with hiring employers. Ask for an introduction; each person says yes or no, and you see their email only if they say yes.
        {ctx.readOnly && employerProfileId && ' This is a read-only preview, so the button to ask is hidden.'}
      </p>
      {ordered.some((r) => isCommittedMover(intents.get(r.memberId))) && (
        <p className="text-sm text-muted-foreground">People who said at sign-up that they plan to move to the area come first.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
      {ordered.map((r) => {
        const s = status.get(r.memberId)
        return (
          <li key={r.memberId} className="space-y-3 rounded-lg border border-border bg-card p-4">
            <div>
              <p className="font-semibold">{[r.firstName, r.lastName].filter(Boolean).join(' ')}</p>
              {(r.classYear || r.degree || r.major) && <p className="text-xs text-muted-foreground">{[r.classYear && `Class of ${r.classYear}`, r.degree, r.major].filter(Boolean).join(' · ')}</p>}
              {r.dossierSummary && <p className="mt-2 text-sm">{r.dossierSummary}</p>}
            </div>
            {s?.status === 'ACCEPTED' && s.email ? (
              <p className="text-sm">
                Intro accepted:{' '}
                <a href={`mailto:${s.email}`} className="text-primary hover:underline">
                  {s.email}
                </a>
              </p>
            ) : employerProfileId && !ctx.readOnly ? (
              <IntroAskButton slug={ctx.institution.slug} memberId={r.memberId} done={s ? (s.status === 'DECLINED' ? 'They declined.' : 'Intro requested.') : null} />
            ) : null}
          </li>
        )
      })}
      </ul>
    </div>
  )
}


export async function EmployerPage({ ctx }: Props) {
  const employerProfileId = await employerProfileFor(ctx)
  if (!employerProfileId) return <EmptyState icon={Building2} title="Not approved here yet" description="Career Services approves employers before they can post roles." />
  const [profile, link, roles] = await Promise.all([
    prisma.employerProfile.findUniqueOrThrow({ where: { id: employerProfileId }, select: { companyName: true, companyWebsite: true, companyIndustry: true, logoUrl: true } }),
    prisma.institutionEmployer.findUnique({
      where: { institutionId_employerProfileId: { institutionId: ctx.institution.id, employerProfileId } },
      select: { packageTier: true, featuredUntil: true },
    }),
    employerRoles(ctx.institution.id, employerProfileId),
  ])
  const workforce = orgKindOf(ctx.institution.orgType) === 'workforce'
  const orgSettings = workforce ? await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { orgType: true, enabledFeatures: true } }) : null
  const counts = await alumniAtCompanies(ctx.institution.id, [{ companyId: null, normalized: normalizeOrgName(profile.companyName) }])
  const alumni = [...counts.values()][0] ?? 0
  const featured = link?.packageTier === 'FEATURED' && link.featuredUntil && link.featuredUntil > new Date()
  // A workforce organization's member employer marks its own jobs open to relocators (relocation-network.ts).
  const relocTags = workforce ? await tagsForPostings(roles.map((r) => r.id)) : new Map<string, JobTagRow[]>()
  return (
    <div className="space-y-6">
      <section aria-label="Your page" className="flex items-center gap-4 rounded-lg border border-border bg-card p-4">
        {profile.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- employer-hosted logo
          <img src={profile.logoUrl} alt="" className="size-12 rounded object-contain" />
        )}
        <div>
          <p className="font-semibold">{profile.companyName}</p>
          <p className="text-sm text-muted-foreground">
            {[profile.companyIndustry, profile.companyWebsite, alumni > 0 && `${alumni} ${ctx.institution.name} ${alumni === 1 ? 'alum' : 'alumni'} on your team`, featured && `Featured until ${fmt(link!.featuredUntil)}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </section>
      {!ctx.readOnly && (
        <section aria-labelledby="post-role" className="space-y-3 rounded-lg border border-border bg-card p-4">
          <h2 id="post-role" className="text-base font-semibold">
            Post a role for {ctx.institution.name} alumni
          </h2>
          <EmployerRoleForm slug={ctx.institution.slug} publicBoard={orgSettings ? { orgName: ctx.institution.name, on: publicJobsDefault(orgSettings) } : undefined} />
        </section>
      )}
      <section aria-labelledby="roles" className="space-y-2">
        <h2 id="roles" className="text-base font-semibold">
          Your roles here
        </h2>
        {roles.length ? (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
            {roles.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2 p-3">
                <span className="space-y-1">
                  <span className="block">
                    {r.title}
                    {r.location ? ` · ${r.location}` : ''}
                  </span>
                  {workforce && !ctx.readOnly && r.status !== 'rejected' && (
                    <JobRelocationTagControl slug={ctx.institution.slug} postingId={r.id} title={r.title} by="employer" current={settableTagOf(relocTags.get(r.id))?.tag ?? null} months={settableTagOf(relocTags.get(r.id))?.months ?? null} />
                  )}
                </span>
                <span className="text-muted-foreground">
                  {r.status === 'approved' && !r.institutionScopeId ? 'Live on the public board' : employerRoleStatusLabel(r.status, ctx.institution.name)} · {fmt(r.createdAt)}
                  {r.status === 'rejected' && r.rejectionReason && <span className="block text-xs">{r.rejectionReason}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No roles yet.</p>
        )}
      </section>
      <EmployerCapstones ctx={ctx} />
    </div>
  )
}

// ── Career Services › Student tools ─────────────────────────────────────────

export async function CareerStudents({ ctx }: Props) {
  const c = await studentCounts(ctx.institution.id)
  const batch = Math.min(c.invitable, 100)
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Students and alumni who graduated in the last five years. Add students through the roster CSV with affiliation STUDENT (Admin › Roster, or your
        Handshake export). They get a first-job invitation, then the 6, 18 and 24-month check-ins.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Students on the roster" value={c.students.toLocaleString()} />
        <StatTile label="Recent grads" value={c.recentGrads.toLocaleString()} />
        <StatTile label="Joined" value={c.joined.toLocaleString()} />
        <StatTile label="Not invited yet" value={c.invitable.toLocaleString()} />
      </div>
      {!ctx.readOnly && batch > 0 ? (
        <ConfirmActionButton
          label={`Invite ${batch} students and recent grads`}
          confirm={ctx.institution.isDemo ? `Record ${batch} invitations? Nothing is emailed on a demo.` : `Email ${batch} students and recent grads a one-click invitation from ${ctx.institution.name} Career Services?`}
          confirmLabel={ctx.institution.isDemo ? 'Record invitations' : 'Send invitations'}
          run={inviteStudents.bind(null, ctx.institution.slug)}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Everyone has been invited or has joined.</p>
      )}
    </div>
  )
}
