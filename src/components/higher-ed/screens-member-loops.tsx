// The member loops on existing workforce screens (src/lib/workforce/member-loops.ts): the participant's Home cards, the
// anonymous list on a hiring member company's Hiring tab, and the organization's counts on Layoff seats. No new tabs.

import { Users } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { acceptedContacts, exchangeAnswered, exchangeFor, exchangeTotals, interestStatus } from '@/lib/workforce/talent-exchange'
import { myHousehold } from '@/lib/workforce/household'
import { exchangeCell, yearsBand } from '@/lib/workforce/member-loops'
import { ExchangeInterestButton, ExchangeOptIn, PartnerInvite } from './MemberLoopsControls'

// ── Participant Home ────────────────────────────────────────────────────────

export async function MemberLoopsHome({ ctx }: { ctx: WorkspaceContext }) {
  if (!ctx.memberId) return null
  const me = await prisma.institutionMember.findUnique({ where: { id: ctx.memberId }, select: { memberCompanyId: true, affiliation: true } })
  if (!me || me.affiliation !== 'PARTICIPANT') return null
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  // Laid off by a member company: the talent exchange. Anyone else came in from the region or a campaign: households.
  if (me.memberCompanyId) {
    const [answered, contacts] = await Promise.all([exchangeAnswered(ctx.memberId), acceptedContacts(ctx.institution.id, ctx.memberId)])
    if (answered && !contacts.length) return null
    return (
      <div className="space-y-4">
        {!answered && (
          <section aria-labelledby="exchange-ask" className="space-y-2 rounded-lg border border-primary/40 bg-card p-4">
            <h2 id="exchange-ask" className="text-base font-semibold">
              Be seen first by {org} companies that are hiring
            </h2>
            <p className="text-sm text-muted-foreground">
              Other member companies hiring in your field see your skills, kind of work and years of experience, never your name. If one is interested, we
              ask you. Only if you say yes do you each see the other&apos;s contact details. Your former employer never sees you here.
            </p>
            {!ctx.readOnly && <ExchangeOptIn slug={ctx.institution.slug} />}
          </section>
        )}
        {contacts.length > 0 && (
          <section aria-labelledby="exchange-contacts" className="space-y-2 rounded-lg border border-border bg-card p-4">
            <h2 id="exchange-contacts" className="text-base font-semibold">
              {contacts.length === 1 ? 'A company you said yes to' : 'Companies you said yes to'}
            </h2>
            <ul className="space-y-1 text-sm">
              {contacts.map((c) => (
                <li key={c.id}>
                  <span className="font-medium">{c.company}</span>
                  {c.contactEmail ? (
                    <>
                      {' '}
                      · {c.contactName ? `${c.contactName}, ` : ''}
                      <a href={`mailto:${c.contactEmail}`} className="text-primary hover:underline">
                        {c.contactEmail}
                      </a>
                    </>
                  ) : (
                    <span className="text-muted-foreground"> · they have your email and will reach out</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    )
  }
  const h = await myHousehold(ctx.memberId)
  if (h?.role === 'partner') return null
  if (h?.joinedAt) {
    return (
      <p className="rounded-lg border border-border bg-card p-4 text-sm" role="status">
        Your partner joined. {org} counts you as one household and can help you both.
      </p>
    )
  }
  return (
    <section aria-labelledby="household" className="space-y-2 rounded-lg border border-border bg-card p-4">
      <h2 id="household" className="text-base font-semibold">
        {h ? 'Your partner hasn’t signed up yet' : 'Moving with a partner who also needs a job?'}
      </h2>
      <p className="text-sm text-muted-foreground">
        Send them your link. When they sign up with it, {org} helps you both as one household. You send it yourself; we never email them.
      </p>
      {!ctx.readOnly && <PartnerInvite slug={ctx.institution.slug} institutionId={ctx.institution.id} />}
    </section>
  )
}

// ── Member company › Hiring ─────────────────────────────────────────────────

export async function TalentExchangeSection(props: { ctx: WorkspaceContext; companyId: string | null; employerProfileId: string | null; namedMemberIds: string[] }) {
  const { ctx } = props
  const { fields, people } = await exchangeFor({ institutionId: ctx.institution.id, companyId: props.companyId, employerProfileId: props.employerProfileId, excludeMemberIds: props.namedMemberIds })
  if (!people.length) return null
  const status = await interestStatus(props.employerProfileId, people.map((p) => p.memberId))
  const org = ctx.institution.programBrandName ?? ctx.institution.name
  return (
    <section aria-labelledby="exchange" className="space-y-3">
      <div>
        <h2 id="exchange" className="text-base font-semibold">
          First look: people other {org} companies had to let go
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {people.length.toLocaleString()} {people.length === 1 ? 'person chose' : 'people chose'} to be seen first by member companies that are hiring
          {fields.length ? `, people in ${fields.slice(0, 3).join(', ')} at the top because you post roles in those fields` : ''}. No names: say you&apos;re interested and
          we ask them. If they say yes, you see their name and email, and they see who to contact here.
          {!fields.length && ' Post a role under Jobs you post to see people in its field first.'}
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {people.map((p) => {
          const s = status.get(p.memberId)
          const band = yearsBand(p.years)
          return (
            <li key={p.memberId} className="space-y-2 rounded-lg border border-border bg-card p-4">
              <div>
                <p className="font-semibold">{s?.status === 'ACCEPTED' && s.name ? s.name : p.label}</p>
                <p className="text-xs text-muted-foreground">{[p.roleFamily ?? 'Kind of work not given', band].filter(Boolean).join(' · ')}</p>
                {p.fieldMatch && <p className="mt-1 text-xs font-medium text-success">In a field you hire for</p>}
                {p.skills.length > 0 && <p className="mt-2 text-sm">{p.skills.join(', ')}</p>}
              </div>
              {s?.status === 'ACCEPTED' && s.email ? (
                <p className="text-sm">
                  Said yes:{' '}
                  <a href={`mailto:${s.email}`} className="text-primary hover:underline">
                    {s.email}
                  </a>
                </p>
              ) : s ? (
                <p className="text-sm text-muted-foreground">{s.status === 'DECLINED' ? 'They said no.' : 'Asked. Waiting for their answer.'}</p>
              ) : props.employerProfileId && !ctx.readOnly ? (
                <ExchangeInterestButton slug={ctx.institution.slug} memberId={p.memberId} fieldMatch={p.fieldMatch} />
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ── Organization › Layoff seats ─────────────────────────────────────────────

export async function ExchangeTotalsNote({ ctx }: { ctx: WorkspaceContext }) {
  const t = await exchangeTotals(ctx.institution.id)
  const cells = [
    { label: 'Chose to be seen first', c: exchangeCell(t.optedIn) },
    { label: 'Companies interested', c: exchangeCell(t.asked) },
    { label: 'Said yes', c: exchangeCell(t.accepted) },
  ]
  return (
    <section aria-labelledby="exchange-totals" className="space-y-2">
      <h2 id="exchange-totals" className="flex items-center gap-2 text-base font-semibold">
        <Users className="size-4" aria-hidden="true" />
        Talent exchange between member companies
      </h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        People laid off by a member company can choose to be seen first, without their names, by the other member companies hiring in their field. You see
        totals only, and a total shows once it reaches 10.
      </p>
      <dl className="grid max-w-xl grid-cols-3 gap-3">
        {cells.map((x) => (
          <div key={x.label} className="rounded-lg border border-border bg-card p-3">
            <dt className="text-xs text-muted-foreground">{x.label}</dt>
            <dd className={x.c.shown ? 'text-2xl font-semibold tabular-nums' : 'text-sm text-muted-foreground'}>{x.c.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
