import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { STATE_NAMES } from '@/lib/workforce/places'
import { formatDate } from '@/lib/crm/labels'
import { GroupHeading } from '@/components/admin/Collapsible'
import { CrmEmailRiskFlag, CrmEmailSourceFlag } from '@/components/admin/CrmEmailRiskFlag'
import { WorkforceOpportunityOpenedTracker } from '@/components/admin/WorkforceBoardsViewTracker'
import {
  KIND_LABELS, MONEY_LABELS, ROLE_LABELS, leadContact, moneyLabel,
  type Funder, type InitiativeContact, type InitiativeKind, type MoneyKind, type Pitch, type ScorePart,
} from '@/lib/workforce/initiatives-core'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Workforce opportunity · CRM' }

const isFuture = (d: Date) => d.getTime() > Date.now()
const asArray = <T,>(j: unknown): T[] => (Array.isArray(j) ? (j as T[]) : [])

/**
 * One workforce initiative: what to act on first (its rank and why, who to reach, the pitch, the money and its deadline), then the
 * reference (what it is, the community's facts, sponsor and funders, source, CRM stage). Found by web research: to verify.
 */
export default async function WorkforceOpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  const r = await prisma.workforceInitiative.findUnique({ where: { id } })
  if (!r) notFound()

  const contacts = asArray<InitiativeContact>(r.contacts)
  const funders = asArray<Funder>(r.funders)
  const parts = asArray<ScorePart>(r.scoreParts)
  const pitch = r.pitch && typeof r.pitch === 'object' && !Array.isArray(r.pitch) ? (r.pitch as unknown as Pitch) : null
  const personIds = contacts.map((c) => c.personId).filter((x): x is string => !!x)

  const [people, opp, signals, boards, merged, mergedInto] = await Promise.all([
    personIds.length
      ? prisma.crmPerson.findMany({ where: { id: { in: personIds }, deletedAt: null }, select: { id: true, fullName: true, email: true, emailVerifiedStatus: true, emailSource: true } })
      : [],
    r.crmOpportunityId
      ? prisma.crmOpportunity.findUnique({ where: { id: r.crmOpportunityId }, select: { id: true, stage: { select: { label: true } }, pipeline: { select: { key: true } } } })
      : null,
    prisma.workforceAreaSignal.findMany({
      where: { state: r.state, OR: [{ boardId: null }, ...(r.level !== 'STATE' && r.boardIds.length ? [{ boardId: { in: r.boardIds } }] : [])] },
      orderBy: [{ eventDate: { sort: 'desc', nulls: 'last' } }], take: 12,
      select: { id: true, kind: true, title: true, detail: true, eventDate: true, url: true, boardId: true },
    }),
    r.boardIds.length ? prisma.workforceBoard.findMany({ where: { id: { in: r.boardIds.slice(0, 30) } }, select: { id: true, name: true } }) : [],
    prisma.workforceInitiative.findMany({ where: { mergedIntoId: r.id }, select: { id: true, name: true, sourceUrl: true }, take: 20 }),
    r.mergedIntoId ? prisma.workforceInitiative.findUnique({ where: { id: r.mergedIntoId }, select: { id: true, name: true } }) : null,
  ])
  const personById = new Map(people.map((p) => [p.id, p]))
  const lead = leadContact(contacts)
  const leadPerson = lead?.personId ? personById.get(lead.personId) : undefined
  const deadlineFuture = r.nextDeadline && isFuture(r.nextDeadline)
  const where = r.level === 'STATE' ? `${STATE_NAMES[r.state] ?? r.state}, statewide` : `${r.communityName ?? r.city ?? ''}${r.communityName || r.city ? ', ' : ''}${r.state}`
  const ordered = [...contacts].sort((a, b) => Number(a.role === 'FUNDER') - Number(b.role === 'FUNDER'))

  return (
    <div className="max-w-4xl space-y-8">
      <WorkforceOpportunityOpenedTracker initiativeId={r.id} state={r.state} score={Math.round(r.score)} moneyKind={r.moneyKind} />
      <nav className="text-sm">
        <Link href="/support/admin/crm/workforce-opportunities" className="text-muted-foreground hover:underline">← Workforce opportunities</Link>
      </nav>

      {r.supersededAt && (
        <p className="rounded-lg bg-muted p-3 text-sm">
          {mergedInto
            ? <>Combined into <Link href={`/support/admin/crm/workforce-opportunities/${mergedInto.id}`} className="underline">{mergedInto.name}</Link> (the same initiative).</>
            : 'Replaced by newer research: not found again with who runs it and money we can reach. Kept for the record.'}
        </p>
      )}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold">{r.name}</h1>
          <p className="text-sm text-muted-foreground">{r.sponsor} · {where} · {KIND_LABELS[r.kind as InitiativeKind] ?? r.kind} · {r.status.toLowerCase()}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-semibold tabular-nums">{Math.round(r.score)}</p>
          <p className="text-xs text-muted-foreground">rank of 100</p>
        </div>
      </header>

      <section className="space-y-5">
        <GroupHeading tone="action">Act on it</GroupHeading>

        <div className="flex flex-wrap items-center gap-3">
          {leadPerson ? (
            <Link href={`/support/admin/crm/people/${leadPerson.id}`} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
              Open {leadPerson.fullName} in the CRM
            </Link>
          ) : (
            <p className="text-sm text-muted-foreground">
              {lead ? `${lead.name} is named but not filed in the CRM yet; the next research run files them.` : 'Nobody named yet. The next research of this area looks again for who runs it.'}
            </p>
          )}
          {opp && <Link href={`/support/admin/crm/pipelines/${opp.pipeline.key}`} className="text-sm underline underline-offset-4">Stage: {opp.stage.label}</Link>}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Who to reach</h3>
            {ordered.length === 0 ? <p className="text-sm text-muted-foreground">Nobody named yet.</p> : (
              <ul className="space-y-2 text-sm">
                {ordered.map((c) => {
                  const p = c.personId ? personById.get(c.personId) : undefined
                  return (
                    <li key={c.name}>
                      <p>
                        {p ? <Link href={`/support/admin/crm/people/${p.id}`} className="font-medium hover:underline">{c.name}</Link> : <span className="font-medium">{c.name}</span>}
                        <span className="text-muted-foreground"> · {ROLE_LABELS[c.role] ?? c.role}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">{[c.title, c.org].filter(Boolean).join(', ')}</p>
                      <p className="text-xs">
                        {p?.email ? <>{p.email}<CrmEmailRiskFlag status={p.emailVerifiedStatus} /><CrmEmailSourceFlag source={p.emailSource} /></> : c.email ? c.email : null}
                        {c.phone ? <span className="ml-2">{c.phone}</span> : null}
                        {c.linkedinUrl ? <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="ml-2 underline">LinkedIn</a> : null}
                        {!c.email && !c.phone && !c.linkedinUrl ? <span className="text-muted-foreground">name only, no published contact</span> : null}
                      </p>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Money</h3>
            <p className="text-sm">
              <span className="font-medium">{r.moneyKind ? MONEY_LABELS[r.moneyKind as MoneyKind] ?? r.moneyKind : 'Not known'}</span>
              {r.dollars ? ` · ${moneyLabel(r.dollars)}` : ''}
              {r.people ? ` · ${r.people.toLocaleString('en-US')} people` : ''}
            </p>
            {r.nextDeadline && (
              <p className={`text-sm ${deadlineFuture ? 'font-medium text-orange' : 'text-muted-foreground'}`}>
                Deadline {formatDate(r.nextDeadline)}{deadlineFuture ? '' : ' (passed)'}
              </p>
            )}
            {r.moneyNote && <p className="text-sm text-muted-foreground">{r.moneyNote}</p>}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">The pitch</h3>
          {pitch ? (
            <div className="space-y-2 rounded-lg border border-orange/40 p-4 text-sm">
              {pitch.why.length > 0 && <ul className="list-disc space-y-1 pl-5">{pitch.why.map((w) => <li key={w}>{w}</li>)}</ul>}
              <p><span className="text-muted-foreground">Opening: </span>{pitch.opening}</p>
              {pitch.ask && <p><span className="text-muted-foreground">Ask: </span>{pitch.ask}</p>}
            </div>
          ) : <p className="text-sm text-muted-foreground">No pitch yet: this came from the first research pass. The current research writes one from the area&apos;s layoffs and data.</p>}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Why it ranks {Math.round(r.score)}</h3>
          {parts.length ? (
            <ul className="space-y-1 text-sm">
              {parts.map((p) => (
                <li key={p.label} className="flex gap-3">
                  <span className="w-14 shrink-0 text-right tabular-nums">{p.points}/{p.max}</span>
                  <span><span className="font-medium">{p.label}</span><span className="text-muted-foreground"> · {p.why}</span></span>
                </li>
              ))}
              {r.status === 'ENDED' && <li className="text-muted-foreground">Ended, so it keeps a fifth of its points.</li>}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{r.scoreWhy ?? 'Ranked by the first research pass; re-ranked when the area is researched again.'}</p>}
        </div>
      </section>

      <section className="space-y-5">
        <GroupHeading>About it</GroupHeading>
        <p className="text-sm">{r.summary}</p>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Community</dt>
            <dd>{where}{r.communityLaborForce ? ` · ${r.communityLaborForce.toLocaleString('en-US')} workers` : ''}</dd>
            {boards.length > 0 && <dd className="text-xs">{boards.map((b, i) => <span key={b.id}>{i ? ', ' : ''}<Link href={`/support/admin/crm/workforce-boards/${b.id}`} className="hover:underline">{b.name}</Link></span>)}</dd>}
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Audience</dt>
            <dd>{r.audience === 'WHITE_COLLAR' ? 'White-collar' : r.audience === 'BLUE_COLLAR' ? 'Blue-collar' : 'White- and blue-collar'}{r.servesDisplaced ? ', serves laid-off or displaced workers' : ''}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sponsor</dt>
            <dd>{r.crmOrgId ? <Link href={`/support/admin/crm/organizations/${r.crmOrgId}`} className="hover:underline">{r.sponsor}</Link> : r.sponsor}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Funders</dt>
            <dd>{funders.length ? funders.map((f) => `${f.name}${f.amount ? ` (${moneyLabel(f.amount)})` : ''}`).join('; ') : 'Not named'}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Source</dt>
            <dd className="break-all"><a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">{r.sourceUrl}</a>{r.sourceDate ? ` · ${formatDate(r.sourceDate)}` : ''} · found {formatDate(r.foundAt)} · to verify</dd>
          </div>
        </dl>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Data centers and AI worry nearby</h3>
          {signals.length === 0 ? <p className="text-sm text-muted-foreground">None found in this area yet.</p> : (
            <ul className="space-y-1 text-sm">
              {signals.map((s) => (
                <li key={s.id}>
                  <span className="text-xs text-muted-foreground">{s.kind === 'DATA_CENTER' ? 'Data center' : 'AI worry'}{s.eventDate ? ` · ${formatDate(s.eventDate)}` : ''}{s.boardId ? '' : ' · statewide'} · </span>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{s.title}</a>
                  {s.detail && <span className="text-muted-foreground"> {s.detail}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        {merged.length > 0 && (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">Also found as</h3>
            <ul className="text-sm text-muted-foreground">{merged.map((m) => <li key={m.id}><a href={m.sourceUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">{m.name}</a></li>)}</ul>
          </div>
        )}
      </section>
    </div>
  )
}
