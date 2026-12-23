// Talent Hub › Relocators: people moving to the region that partners, member employers and the team flagged, and what the organization
// does with each (match to open jobs, introduce to a member employer, hand to a partner, invite). The flag form and "what you flagged"
// list that partners and member employers see in their own views are here too (RelocatorFlagSection).

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { StatTile } from './StatTile'
import { companyRelocators, listRelocators, namedMembers, partnerRelocators } from '@/lib/workforce/relocators'
import { OPEN_STATUSES, describeRelocator, nextStep, readLog, readMatches, relocatorStatusLabel, type FlagSource } from '@/lib/workforce/relocators-core'
import { AnswerHandoffForm, FlagRelocatorForm, HandToPartnerForm, InviteButton, MatchButton, NudgeCompanyForm, RelocatorStatusForm } from './RelocatorForms'

type Props = { ctx: WorkspaceContext; searchParams: object; base: string }

const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : null)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export async function HubRelocators({ ctx }: Props) {
  const slug = ctx.institution.slug
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const [rows, companies, partners] = await Promise.all([
    listRelocators(ctx.institution.id),
    prisma.memberCompany.findMany({ where: { institutionId: ctx.institution.id }, orderBy: { name: 'asc' }, take: 500, select: { id: true, name: true } }),
    prisma.ecosystemPartner.findMany({ where: { institutionId: ctx.institution.id, status: { not: 'DECLINED' } }, orderBy: { name: 'asc' }, take: 300, select: { id: true, name: true } }),
  ])
  const named = await namedMembers(rows.map((r) => r.memberId ?? ''))
  const partnerName = new Map(partners.map((p) => [p.id, p.name]))
  const open = rows.filter((r) => (OPEN_STATUSES as string[]).includes(r.status))
  const edit = !ctx.readOnly
  const companyByName = new Map(companies.map((c) => [c.name.trim().toLowerCase(), c.id]))
  return (
    <div className="space-y-8">
      <p className="max-w-3xl text-sm text-muted-foreground">
        People moving to the region: those who asked for help when they joined through your links, and those flagged by your partners, your member employers and your team. Each one is a hire a local employer could make. Match them to open jobs, introduce them to an employer with a short email you send, or hand them to a partner for training. Partners and employers flag people from their own view, and see how it goes.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Being worked" value={open.length} />
        <StatTile label="Introduced to employers" value={rows.filter((r) => ['INTRODUCED', 'INTERVIEWING', 'HIRED', 'MOVED'].includes(r.status)).length} />
        <StatTile label="Hired or moved here" value={rows.filter((r) => r.status === 'HIRED' || r.status === 'MOVED').length} />
        <StatTile label="Flagged by partners and employers" value={rows.filter((r) => r.source === 'PARTNER' || r.source === 'EMPLOYER').length} />
        <StatTile label="Asked for help through your links" value={rows.filter((r) => r.source === 'CAMPAIGN').length} />
      </div>
      {edit && (
        <details className="rounded-lg border border-border bg-card p-4" open={rows.length === 0}>
          <summary className="cursor-pointer text-sm font-medium text-primary">Add someone moving here</summary>
          <div className="pt-3"><FlagRelocatorForm slug={slug} as="STAFF" org={org} /></div>
        </details>
      )}
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
          No one yet. Add the first person you heard about, or ask a partner or a member employer to flag people they meet who are moving here. It takes them a minute in their view.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const matches = readMatches(r.matchedJobs)
            const step = nextStep(r)
            const shares = !!r.memberId && named.has(r.memberId)
            const topMember = matches.find((m) => m.member)
            const log = readLog(r.log)
            return (
              <li key={r.id} id={`relocator-${r.id}`} className="scroll-mt-24 space-y-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-64 space-y-0.5">
                    <p className="font-medium">{r.name}</p>
                    <p className="text-sm text-muted-foreground">{cap(describeRelocator(r))}</p>
                    <p className="text-xs text-muted-foreground">
                      {[r.sourceName ? `Flagged by ${r.sourceName}` : 'Added by your team', day(r.createdAt), r.email, shares ? 'Joined, shares their profile with employers' : r.memberId ? (r.invitedAt ? `Invited ${day(r.invitedAt)}` : 'On your list') : null].filter(Boolean).join(' · ')}
                      {r.profileUrl && (
                        <>
                          {' · '}
                          <a href={r.profileUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">Profile</a>
                        </>
                      )}
                    </p>
                    {r.note && <p className="text-sm">“{r.note}”</p>}
                  </div>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{relocatorStatusLabel(r.status)}</span>
                </div>
                {step && <p className="text-sm font-medium">Next: {step}</p>}
                {r.handedToPartnerId && (
                  <p className="rounded-md bg-muted/50 p-2 text-sm">
                    Handed to {partnerName.get(r.handedToPartnerId) ?? 'a partner'} {day(r.handedAt)}
                    {r.handoffNote ? `: “${r.handoffNote}”` : ''}
                    {r.partnerAnswer && <span className="block"><span className="font-medium">Their answer:</span> {r.partnerAnswer}</span>}
                  </p>
                )}
                {matches.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Open jobs that fit (matched {day(r.matchedAt)})</p>
                    <ul className="space-y-1 text-sm">
                      {matches.map((m) => (
                        <li key={m.id}>
                          {m.url ? <a href={m.url} target="_blank" rel="noreferrer" className="hover:underline">{m.title}</a> : m.title} · {m.companyName}
                          {m.member && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">Member employer</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {edit && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start gap-3">
                      <MatchButton slug={slug} id={r.id} again={!!r.matchedAt} />
                      {r.email && !r.invitedAt && !shares && <InviteButton slug={slug} id={r.id} />}
                    </div>
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-primary">Introduce them to an employer</summary>
                      <div className="space-y-2 pt-3">
                        <p className="text-xs text-muted-foreground">{shares ? 'They joined and share their profile with employers, so the intro names them.' : 'The intro describes them without their name, until they join and choose to share it.'}</p>
                        <NudgeCompanyForm
                          slug={slug}
                          id={r.id}
                          companies={companies}
                          jobs={matches.map((m) => ({ id: m.id, label: `${m.title} · ${m.companyName}` }))}
                          defaultCompanyId={topMember ? companyByName.get(topMember.companyName.trim().toLowerCase()) : undefined}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-primary">Hand them to a partner</summary>
                      <div className="pt-3"><HandToPartnerForm slug={slug} id={r.id} partners={partners} /></div>
                    </details>
                    <RelocatorStatusForm slug={slug} id={r.id} status={r.status} />
                  </div>
                )}
                {log.length > 1 && (
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">What happened ({log.length})</summary>
                    <ul className="space-y-0.5 pt-2 text-xs text-muted-foreground">
                      {log.map((e, i) => <li key={i}>{day(new Date(e.at))}: {e.text}</li>)}
                    </ul>
                  </details>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/**
 * In a partner's or a member employer's own view: flag someone moving to the region, and see how the people you flagged (and, for a
 * partner, the people handed to you) are doing. A handed person is named only when they joined and share their profile.
 */
export async function RelocatorFlagSection({ ctx, as, ownerId }: { ctx: WorkspaceContext; as: Exclude<FlagSource, 'STAFF'>; ownerId: string }) {
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  const rows = as === 'PARTNER' ? await partnerRelocators(ctx.institution.id, ownerId) : await companyRelocators(ctx.institution.id, ownerId)
  const flagged = rows.filter((r) => (as === 'PARTNER' ? r.sourcePartnerId === ownerId : r.sourceCompanyId === ownerId))
  const handed = as === 'PARTNER' ? rows.filter((r) => r.handedToPartnerId === ownerId) : []
  const named = handed.length ? await namedMembers(handed.map((r) => r.memberId ?? '')) : new Set<string>()
  return (
    <section className="space-y-3" aria-labelledby="reloc-h">
      <h2 id="reloc-h" className="text-base font-semibold">People moving here</h2>
      <p className="text-sm text-muted-foreground">Met someone who is relocating to the region? Tell {org}. They match the person to open jobs and introduce them to local employers, and you see how it goes.</p>
      {!ctx.readOnly && (
        <details className="rounded-lg border border-border bg-card p-4" open={flagged.length === 0}>
          <summary className="cursor-pointer text-sm font-medium text-primary">Flag someone moving here</summary>
          <div className="pt-3"><FlagRelocatorForm slug={ctx.institution.slug} as={as} org={org} /></div>
        </details>
      )}
      {handed.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Handed to you by {org}</h3>
          <ul className="space-y-3">
            {handed.map((r) => (
              <li key={r.id} className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
                <p className="font-medium">{r.memberId && named.has(r.memberId) ? `${r.name}, ${describeRelocator(r)}` : cap(describeRelocator(r))}</p>
                {r.handoffNote && <p className="text-muted-foreground">{org} asks: “{r.handoffNote}”</p>}
                {!(r.memberId && named.has(r.memberId)) && <p className="text-xs text-muted-foreground">Their name is shared once they join and agree. Reply to {org} to be put in touch.</p>}
                {r.partnerAnswer ? <p className="rounded-md bg-muted/50 p-2">Your answer: {r.partnerAnswer}</p> : !ctx.readOnly && <AnswerHandoffForm slug={ctx.institution.slug} id={r.id} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      {flagged.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">You flagged</h3>
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {flagged.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>
                  <span className="font-medium">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">{cap(describeRelocator(r))} · {day(r.createdAt)}</span>
                </span>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{relocatorStatusLabel(r.status)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
