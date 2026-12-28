import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { ttlCached } from '@/lib/admin/ttl-cache'
import { AdminFilterBar } from '@/components/admin/AdminFilterBar'
import { LinkButtonGroup } from '@/components/admin/LinkButtonGroup'
import { PageSizePicker, readPageSize } from '@/components/admin/PageSizePicker'
import { CollegesViewTracker } from '@/components/admin/WorkforceBoardsViewTracker'
import { COLLEGE_SECTORS, COLLEGE_SIZES, boardCountyKeys } from '@/lib/workforce/board-area'
import { CrmDealStatusSelect } from '@/components/admin/CrmDealStatusSelect'
import { COLLEGE_ROLES, type CollegeRole } from '@/lib/workforce/college-pages'
import { INTEREST_THEMES, isPersonalEmail, type InterestTheme, type ScoreParts } from '@/lib/workforce/college-score'
import { SIGNAL_LABELS, type SignalKind } from '@/lib/workforce/college-signals'

export const maxDuration = 60

const BASE = '/support/admin/crm/colleges'
const SORTS = [
  { key: 'rank', label: 'Rank' },
  { key: 'signals', label: 'Signals' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'interest', label: 'Interest' },
  { key: 'name', label: 'Name' },
] as const
const TIERS = [
  { key: 'AB', label: 'A and B' },
  { key: 'A', label: 'A' },
  { key: 'B', label: 'B' },
  { key: 'all', label: 'All' },
] as const
const RELATIONSHIP_FILTERS = [
  { key: '', label: 'Any' },
  { key: 'crm', label: 'P0–P2 contact' },
  { key: 'deal', label: 'Has a deal' },
] as const
/** Signal filters: a kind, or the Lilly AI grants, or enrollment down 10% or more. */
const SIGNAL_FILTERS = [
  { key: '', label: 'Any signal' },
  { key: 'lilly', label: 'Lilly AI grant' },
  { key: 'AI_GRANT', label: 'AI grant' },
  { key: 'AI_PARTNERSHIP', label: 'AI partnership' },
  { key: 'LIFETIME_CAREER', label: 'Lifetime alumni career help' },
  { key: 'CAREER_GUARANTEE', label: 'Career guarantee' },
  { key: 'enrollDown', label: 'Enrollment down 10%+' },
  { key: 'OPERATING_DEFICIT', label: 'Operating deficit' },
  { key: 'PROGRAM_CUTS', label: 'Program cuts' },
  { key: 'LEADERSHIP_CHANGE', label: 'New leadership' },
  { key: 'COMPETITOR_CUSTOMER', label: 'Buys a similar product' },
  { key: 'OES_LEARNING_HOUSE', label: 'OES or Learning House partner' },
  { key: 'OPM_PARTNER', label: 'Worked with an OPM' },
  { key: 'INNOVATION_MEMBER', label: 'Reinventing higher ed' },
  { key: 'CONFERENCE_PRESENCE', label: 'Higher-ed conference' },
  { key: 'ALUMNI_ON_NEXTCHAPTER', label: 'Candidates on NextChapter' },
  { key: 'ENTREPRENEURSHIP', label: 'Entrepreneurship center' },
  { key: 'KNOWN_CONTACT', label: 'Someone we know' },
] as const
const CONTACT_FILTERS = [
  { key: '', label: 'Any' },
  { key: 'leader', label: 'Named leader' },
  { key: 'personal', label: 'Leader with own email' },
] as const

const getCollegeStates = ttlCached(10 * 60 * 1000, () =>
  prisma.localCollege.groupBy({ by: ['state'], orderBy: { state: 'asc' } }),
)

/** Carnegie 2021 basic classes, shortened. */
function carnegieLabel(c: number | null): string | null {
  if (c == null) return null
  if (c === 15) return 'R1 research'
  if (c === 16) return 'R2 research'
  if (c === 17) return 'Doctoral/professional'
  if (c >= 18 && c <= 20) return "Master's"
  if (c === 21 || c === 22) return 'Baccalaureate'
  if (c === 23) return 'Baccalaureate/associate'
  if (c <= 14) return "Associate's"
  if (c === 29) return 'Business school'
  if (c === 27 || c === 28) return 'Engineering/technology'
  return 'Special focus'
}

export default async function CollegesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin()
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const state = sp.state ?? ''
  const tier = TIERS.some((t) => t.key === sp.tier) ? sp.tier! : 'AB'
  const sort = SORTS.some((s) => s.key === sp.sort) ? sp.sort! : 'rank'
  const contactsFilter = CONTACT_FILTERS.some((c) => c.key === sp.contacts) ? sp.contacts! : ''
  const theme = sp.theme && sp.theme in INTEREST_THEMES ? (sp.theme as InterestTheme) : ''
  const rel = RELATIONSHIP_FILTERS.some((r) => r.key === sp.rel) ? sp.rel! : ''
  const signal = SIGNAL_FILTERS.some((f) => f.key === sp.signal) ? sp.signal! : ''
  // Colleges with the chosen signal: ids only, bounded by kind (at most ~2k narrow rows).
  const signalIds = signal
    ? (await prisma.collegeSignal.findMany({
        where: signal === 'lilly' ? { kind: 'AI_GRANT', sourceKey: { contains: 'Lilly' } }
          : signal === 'enrollDown' ? { kind: 'ENROLLMENT_CHANGE', value: { lte: -0.1 } }
          : { kind: signal },
        select: { collegeId: true },
      }).catch(() => [])).map((r) => r.collegeId)
    : null
  // Colleges whose CRM organization has a deal, for the filter and the column.
  // (Only needed for the "Has a deal" filter — LocalCollege.crmOrgId is a
  // plain column, not a relation, so it cannot be filtered through one.)
  const dealOrgs = rel === 'deal'
    ? await prisma.crmOrganization.findMany({ where: { dealStatus: { not: null } }, select: { id: true } })
    : []
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const perPage = readPageSize(sp.per)

  const where: Prisma.LocalCollegeWhereInput = {
    rank: { not: null },
    ...(tier === 'AB' ? { tier: { in: ['A', 'B'] } } : tier === 'all' ? {} : { tier }),
    ...(state ? { state } : {}),
    ...(signalIds ? { id: { in: signalIds } } : {}),
    ...(theme ? { interestSignals: { has: theme } } : {}),
    ...(rel === 'crm' ? { relationship: { not: null } } : rel === 'deal' ? { crmOrgId: { in: dealOrgs.map((o) => o.id) } } : {}),
    ...(q ? {
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
        { chiefName: { contains: q, mode: 'insensitive' } },
      ],
    } : {}),
  }
  // Filters/sorts need every match, but only a few columns of each: the heavy
  // rows (full college + contacts) are loaded for the visible page alone.
  const needParts = sort === 'contacts' || sort === 'interest' || sort === 'signals'
  const [matches, states] = await Promise.all([
    prisma.localCollege.findMany({
      where,
      orderBy: { rank: 'asc' },
      select: { id: true, name: true, rank: true, ...(needParts ? { scoreParts: true } : {}) },
    }),
    getCollegeStates(),
  ])
  // The contact filters are the only thing that needs contacts for every match.
  const filterContacts = contactsFilter
    ? await prisma.collegeContact.findMany({
        where: { collegeId: { in: matches.map((c) => c.id) }, name: { not: null } },
        select: { collegeId: true, name: true, email: true },
      })
    : []
  const leadersById = new Map<string, typeof filterContacts>()
  for (const c of filterContacts) {
    if (c.name) leadersById.set(c.collegeId, [...(leadersById.get(c.collegeId) ?? []), c])
  }
  const hasLeader = (id: string) => (leadersById.get(id) ?? []).length > 0
  const hasPersonal = (id: string) => (leadersById.get(id) ?? []).some((c) => isPersonalEmail(c.email, c.name))

  let ranked = matches.filter((c) =>
    contactsFilter === 'leader' ? hasLeader(c.id)
    : contactsFilter === 'personal' ? hasPersonal(c.id)
    : true)
  const partsOf = (c: { scoreParts?: unknown }) => (c.scoreParts ?? {}) as unknown as ScoreParts
  if (sort === 'contacts') ranked = [...ranked].sort((a, b) => (partsOf(b).contacts ?? 0) - (partsOf(a).contacts ?? 0) || (a.rank ?? 0) - (b.rank ?? 0))
  if (sort === 'interest') ranked = [...ranked].sort((a, b) => (partsOf(b).interest ?? 0) - (partsOf(a).interest ?? 0) || (a.rank ?? 0) - (b.rank ?? 0))
  if (sort === 'signals') ranked = [...ranked].sort((a, b) => (partsOf(b).signals?.total ?? 0) - (partsOf(a).signals?.total ?? 0) || (a.rank ?? 0) - (b.rank ?? 0))
  if (sort === 'name') ranked = [...ranked].sort((a, b) => a.name.localeCompare(b.name))

  const total = ranked.length
  const totalPages = Math.max(1, Math.ceil(total / perPage))
  const pageIds = ranked.slice((page - 1) * perPage, page * perPage).map((c) => c.id)

  // Full rows, contacts, boards and deal statuses for just this page, in one go.
  const pageRowsRaw = await prisma.localCollege.findMany({ where: { id: { in: pageIds } } })
  const rowById = new Map(pageRowsRaw.map((c) => [c.id, c]))
  const pageRows = pageIds.map((id) => rowById.get(id)).filter((c): c is NonNullable<typeof c> => !!c)
  const pageStates = [...new Set(pageRows.map((c) => c.state))]
  const [contacts, boards, orgs, accounts, pageSignals] = await Promise.all([
    prisma.collegeContact.findMany({ where: { collegeId: { in: pageIds } } }),
    // The board for each college on the page, for the link to its area.
    prisma.workforceBoard.findMany({
      where: { state: { in: pageStates } },
      select: { id: true, name: true, state: true, counties: true, placeCounties: true, statewide: true },
    }),
    prisma.crmOrganization.findMany({
      where: { id: { in: pageRows.map((c) => c.crmOrgId).filter((id): id is string => !!id) } },
      select: { id: true, dealStatus: true },
    }),
    // Colleges that are already customers (a workspace linked to the CRM record).
    prisma.institution.findMany({
      where: { crmOrganizationId: { in: pageRows.map((c) => c.crmOrgId).filter((id): id is string => !!id) } },
      select: { crmOrganizationId: true },
    }).catch(() => [] as { crmOrganizationId: string | null }[]),
    // This page's signals, with their sources.
    prisma.collegeSignal.findMany({
      where: { collegeId: { in: pageIds } },
      select: { collegeId: true, kind: true, label: true, sourceUrl: true, verified: true },
    }).catch(() => [] as { collegeId: string; kind: string; label: string; sourceUrl: string | null; verified: boolean }[]),
  ])
  const signalsByCollege = new Map<string, typeof pageSignals>()
  for (const s of pageSignals) signalsByCollege.set(s.collegeId, [...(signalsByCollege.get(s.collegeId) ?? []), s])
  const customerOrgIds = new Set(accounts.map((a) => a.crmOrganizationId))
  const byCollege = new Map<string, typeof contacts>()
  for (const c of contacts) byCollege.set(c.collegeId, [...(byCollege.get(c.collegeId) ?? []), c])
  const parts = (c: (typeof pageRows)[number]) => (c.scoreParts ?? {}) as unknown as ScoreParts
  const boardFor = (c: (typeof pageRows)[number]) => {
    const inState = boards.filter((b) => b.state === c.state)
    const local = inState.filter((b) => !b.statewide)
    return (local.length ? local : inState).find((b) => {
      const keys = boardCountyKeys(b)
      return keys === 'all' || (!!c.countyKey && keys.includes(c.countyKey.replace(/\s+/g, '')))
    })
  }
  const dealByOrg = new Map(orgs.map((o) => [o.id, o.dealStatus]))

  const params: Record<string, string> = { q, state, tier, sort, contacts: contactsFilter, theme, rel, signal, per: String(perPage) }
  const href = (over: Record<string, string>) => {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...params, page: '1', ...over })) if (v) qs.set(k, v)
    return `${BASE}?${qs}`
  }
  const roleOrder = Object.keys(COLLEGE_ROLES) as CollegeRole[]

  return (
    <div className="space-y-4">
      <CollegesViewTracker q={q} state={state} tier={tier} sort={sort} contacts={contactsFilter} theme={theme} rel={rel} signal={signal} results={total} />
      <header>
        <h1 className="text-2xl font-semibold">Higher education</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Every college, community colleges and graduate schools included, ranked as a pilot partner for mid-career alumni facing layoffs and AI. The score
          (out of 100) adds four parts: contacts (30) — a named leader with their own email for career services, alumni,
          development and executive education; fit (30) — four-year colleges whose alumni are white-collar professionals,
          plus layoffs filed nearby; size (20) — 1,000–20,000 students is best, very selective schools lose most of it
          because they run their own alumni programs; interest (20) — what the college&apos;s own pages say about AI,
          reskilling, alumni career help, lifelong learning and executive education. On top of that, a relationship: a P0
          or P1 alumni-office or partnership contact in the CRM, a live deal, or someone on our team who knows a leader there
          adds 30 to 40 and puts the college in tier A; a warm contact (marked hot or warm, or they have replied) adds 20 to 25
          and puts it in tier B at least. A LinkedIn connection alone adds 3. P2 and our own sends do not count as a relationship. A contact counts when they are affiliated
          with the college or their email is on its own campus domain. Prospect signals fill 55 of the 100: AI money
          (NSF AI awards since 2024, Lilly Endowment and other AI grants, corporate AI-education programs), a stated focus on
          alumni (lifetime career help, career guarantees, alumni career help on its pages, up to 8), pressure (undergraduate enrollment 2018-19 to
          2023-24, expenses above revenue, program cuts, new leadership, 1,000-9,999 students), buying signals (customers
          of similar career and alumni products, OES or Learning House partners, OPM partners a little, reinvention
          commitments, higher-ed conference presenters, executive education, entrepreneurship, workforce programs,
          budget), layoffs nearby, the contact details we hold, whether it can move fast (independent and
          small), alumni giving (private gifts as a share of the budget and a mid-size endowment; mega donors score
          nothing), alumni in fields most exposed to AI with a program that could help them, and a bonus point for real candidates registered on
          NextChapter; each signal links to its source. Community colleges are ranked with the rest; tier A is 58 and over, B 45 to 58. &quot;Start with&quot; is the office to approach first. Re-ranked weekly, and at once when a deal status
          is set here.
        </p>
      </header>

      <AdminFilterBar
        basePath={BASE}
        searchValue={q}
        searchPlaceholder="Search college, city or president…"
        filters={[
          { key: 'state', label: 'State', value: state, options: [{ value: '', label: 'Any state' }, ...states.map((s) => ({ value: s.state, label: s.state }))] },
          { key: 'signal', label: 'Signal', value: signal, options: SIGNAL_FILTERS.map((f) => ({ value: f.key, label: f.label })) },
          {
            key: 'theme', label: 'Interest', value: theme,
            options: [{ value: '', label: 'Any interest' }, ...(Object.keys(INTEREST_THEMES) as InterestTheme[]).map((t) => ({ value: t, label: INTEREST_THEMES[t].label }))],
          },
        ]}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <LinkButtonGroup label="Tier" items={TIERS.map((t) => ({ label: t.label, active: t.key === tier, href: href({ tier: t.key }) }))} />
        <LinkButtonGroup label="Relationship" items={RELATIONSHIP_FILTERS.map((r) => ({ label: r.label, active: r.key === rel, href: href({ rel: r.key }) }))} />
        <LinkButtonGroup label="Contacts" items={CONTACT_FILTERS.map((c) => ({ label: c.label, active: c.key === contactsFilter, href: href({ contacts: c.key }) }))} />
        <LinkButtonGroup label="Sort by" items={SORTS.map((s) => ({ label: s.label, active: s.key === sort, href: href({ sort: s.key }) }))} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{total.toLocaleString()} colleges</p>
        <PageSizePicker basePath={BASE} params={params} current={perPage} label="colleges" />
      </div>

      {pageRows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="font-medium">No colleges match.</p>
          <p className="mt-1 text-sm text-muted-foreground">Try tier &quot;All&quot;, another state, or a shorter search.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50 text-left">
                <th className="px-2 py-1.5 text-right font-medium">#</th>
                <th className="px-3 py-1.5 font-medium">College</th>
                <th className="px-2 py-1.5 text-right font-medium" title="Contacts / fit / size / interest / signals, + relationship">Score</th>
                <th className="px-2 py-1.5 font-medium">Deal</th>
                <th className="px-2 py-1.5 font-medium">Signals</th>
                <th className="px-2 py-1.5 font-medium">Interest</th>
                <th className="px-2 py-1.5 font-medium">Contacts</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((c) => {
                const p = parts(c)
                const board = boardFor(c)
                const list = (byCollege.get(c.id) ?? []).sort((a, b) => roleOrder.indexOf(a.role as CollegeRole) - roleOrder.indexOf(b.role as CollegeRole))
                return (
                  <tr key={c.id} className="border-b border-border align-top last:border-0">
                    <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">{c.rank}</td>
                    <td className="max-w-sm px-3 py-2">
                      <p className="font-medium">
                        {c.website ? <a href={c.website} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">{c.name}</a> : c.name}
                        <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">Tier {c.tier}</span>
                        {c.relationship && (
                          <span className="ml-1 rounded-full bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold text-brand" title="Highest priority of anyone you have in the CRM here">
                            {c.relationship} contact
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[c.city && `${c.city}, ${c.state}`, carnegieLabel(c.carnegie) ?? (c.sector ? COLLEGE_SECTORS[c.sector] : null),
                          c.size ? `${COLLEGE_SIZES[c.size]} students` : null,
                          c.admitRate != null ? `${Math.round(c.admitRate * 100)}% admitted` : null].filter(Boolean).join(' · ')}
                      </p>
                      {c.chiefName && <p className="text-xs text-muted-foreground">{c.chiefName}{c.chiefTitle ? `, ${c.chiefTitle}` : ''}{c.phone ? ` · ${c.phone}` : ''}</p>}
                      {board && (
                        <p className="text-xs">
                          <Link href={`/support/admin/crm/workforce-boards/${encodeURIComponent(board.id)}`} className="text-primary hover:underline">{board.name}</Link>
                        </p>
                      )}
                      {p.startWith && (
                        <p className="mt-1 text-xs">
                          <span className="font-medium">Start with: </span>{p.startWith.office}
                          {p.startWith.person && <span className="text-muted-foreground"> ({p.startWith.person})</span>}
                          <span className="block text-muted-foreground">{p.startWith.why}</span>
                        </p>
                      )}
                      {p.notes?.length > 0 && <p className="text-xs text-muted-foreground">{p.notes.join(' · ')}</p>}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      <span className="font-semibold tabular-nums">{c.score?.toFixed(0)}</span>
                      <span className="block text-[11px] tabular-nums text-muted-foreground" title="Contacts / fit / size / interest, + relationship">
                        {[p.contacts, p.fit, p.size, p.interest].map((v) => Math.round(v ?? 0)).join(' / ')}
                        {p.signals ? ` / ${p.signals.total} sig` : ''}
                        {p.relationship ? ` + ${Math.round(p.relationship)}` : ''}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <CrmDealStatusSelect collegeId={c.id} value={c.crmOrgId ? dealByOrg.get(c.crmOrgId) ?? null : null} />
                      {c.crmOrgId && (
                        <Link href={`/support/admin/crm/organizations/${c.crmOrgId}`} className="mt-1 block text-[11px] text-primary hover:underline">In the CRM</Link>
                      )}
                      {c.crmOrgId && customerOrgIds.has(c.crmOrgId) && (
                        <Link href="/support/admin/institutions" className="mt-1 block text-[11px] text-primary hover:underline">Customer account</Link>
                      )}
                    </td>
                    <td className="min-w-56 px-2 py-2 text-xs">
                      {(signalsByCollege.get(c.id) ?? []).length === 0 ? (
                        <span className="text-muted-foreground">None found</span>
                      ) : (
                        <ul className="space-y-0.5">
                          {(signalsByCollege.get(c.id) ?? []).map((s, i) => (
                            <li key={i}>
                              <span className="text-muted-foreground">{SIGNAL_LABELS[s.kind as SignalKind] ?? s.kind}: </span>
                              {s.sourceUrl ? <a href={s.sourceUrl} target="_blank" rel="noreferrer" className="hover:underline">{s.label}</a> : s.label}
                              {!s.verified && <span className="text-muted-foreground"> (to verify)</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex max-w-48 flex-wrap gap-1">
                        {c.interestSignals.length === 0 && <span className="text-xs text-muted-foreground">{c.contactsCheckedAt ? 'None found' : 'Not read'}</span>}
                        {c.interestSignals.map((t) => (
                          <span key={t} className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{INTEREST_THEMES[t as InterestTheme]?.label ?? t}</span>
                        ))}
                      </div>
                    </td>
                    <td className="min-w-80 px-2 py-2 text-xs">
                      {list.length === 0 ? (
                        <span className="text-muted-foreground">{c.contactsCheckedAt ? (c.contactsPagesRead ? 'None named on its site' : 'Site could not be read') : 'Not read'}</span>
                      ) : (
                        <ul className="space-y-1">
                          {list.map((k) => (
                            <li key={k.id}>
                              <span className="text-muted-foreground">{COLLEGE_ROLES[k.role as CollegeRole]?.label ?? k.role}: </span>
                              {k.name ? (
                                k.crmPersonId ? (
                                  <Link href={`/support/admin/crm/people/${k.crmPersonId}`} className="text-primary hover:underline" title="In the CRM">{k.name}</Link>
                                ) : (
                                  <a href={k.sourceUrl} target="_blank" rel="noreferrer" className="hover:underline">{k.name}</a>
                                )
                              ) : (
                                <a href={k.sourceUrl} target="_blank" rel="noreferrer" className="text-muted-foreground hover:underline">office</a>
                              )}
                              {k.title && <span className="text-muted-foreground">, {k.title}</span>}
                              {k.email && <> · <a href={`mailto:${k.email}`} className="hover:underline">{k.email}</a></>}
                              {!k.email && k.guessedEmail && (
                                <> · <a href={`mailto:${k.guessedEmail}`} className="hover:underline" title={`Guessed from the college's address format: ${k.guessedEmailBasis ?? ''}. Not confirmed.`}>{k.guessedEmail}</a> <span className="text-muted-foreground">(guessed)</span></>
                              )}
                              {k.phone && <> · <span className="whitespace-nowrap">{k.phone}</span></>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-muted-foreground">Page {page} of {totalPages}</span>
          <span className="flex gap-2">
            {page > 1 && <Link href={href({ page: String(page - 1) })} className="rounded-md border border-border px-3 py-1.5 hover:bg-muted">Previous</Link>}
            {page < totalPages && <Link href={href({ page: String(page + 1) })} className="rounded-md border border-border px-3 py-1.5 hover:bg-muted">Next</Link>}
          </span>
        </nav>
      )}
    </div>
  )
}
