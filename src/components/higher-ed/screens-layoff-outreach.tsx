// Talent Hub › Layoff seats, "Layoffs in your region": for each layoff notice, the company's people NextChapter holds (HR first; an
// email only when Hunter called it deliverable), the organization's own contacts, one primary action ("Offer rapid response", a draft
// it sends from its own mail, with a follow-up reminder) and the sign-up page creator right there.

import Link from 'next/link'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { contactsForNotices, offerContext, outreachForNotices } from '@/lib/workforce/layoff-outreach'
import type { CompanyContact } from '@/lib/workforce/layoff-outreach-core'
import { NextStepCard } from '@/components/workforce/NextStepCard'
import { layoffNextSteps } from '@/lib/workforce/ai-retraining-data'
import { orgBoardHref, type NextStep } from '@/lib/workforce/ai-retraining'
import { orgRegion, regionRecruit } from '@/lib/workforce/industries-data'
import { prisma } from '@/lib/prisma'
import { mainOrigin } from '@/lib/org-hosts'
import { rapidResponseDraft } from '@/lib/workforce/layoff-outreach-core'
import type { Draft } from '@/lib/workforce/relocators-core'
import { AcceptedButton, AddLayoffContactForm, FollowUpDoneButton, NoticeOutreachDetails, OfferRapidResponseForm } from './LayoffOutreachForms'

type Notice = { id: string; employer: string; state: string | null; county: string | null; noticeDate: Date | null; employees: number | null; sourceUrl: string | null; companyId: string | null; promotedOrgId: string | null; responseId: string | null; naicsSector?: string | null; workforceBoardId?: string | null }

const day = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : null)

function ContactLine({ c }: { c: CompanyContact }) {
  return (
    <li className="space-y-0.5">
      <p>
        <span className="font-medium">{c.name}</span>
        {c.title ? ` · ${c.title}` : ''}
        {c.from === 'org' && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">Added by your team</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        {[c.email ?? (c.from === 'nc' ? 'No confirmed email' : null), c.phone].filter(Boolean).join(' · ')}
        {c.linkedin && (
          <>
            {' · '}
            <a href={c.linkedin} target="_blank" rel="noreferrer" className="text-primary hover:underline">LinkedIn</a>
          </>
        )}
      </p>
    </li>
  )
}

/** A demo guest (read-only) sees the offer "Offer rapid response" writes, as text only: nothing is saved or sent. */
function ReadOnlyOffer({ draft }: { draft: Draft }) {
  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled aria-describedby="reach-out-why" className="nc-action inline-flex h-9 cursor-not-allowed items-center rounded-lg px-4 text-sm font-semibold opacity-60">Reach out to the employer</button>
        <span id="reach-out-why" className="text-xs text-muted-foreground">Sample, read-only: a demo saves and sends nothing. On your own portal you pick who it goes to, then send it from your own email.</span>
      </div>
      <p className="font-medium">The email it writes</p>
      <p><span className="text-muted-foreground">Subject:</span> {draft.subject}</p>
      <p className="whitespace-pre-line">{draft.body}</p>
    </div>
  )
}

/** Each notice's next step, by the industry the filing gives (notices name no job titles, so the industry's staffing pattern stands in). */
async function nextStepsFor(institutionId: string, notices: Notice[]) {
  const sectors = [...new Set(notices.map((n) => n.naicsSector).filter((s): s is string => !!s))]
  if (!sectors.length) return null
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { profile: true, enabledFeatures: true, orgType: true } }).catch(() => null)
  const region = inst ? await orgRegion(inst).catch(() => null) : null
  if (!region) return null
  const recruit = await regionRecruit(region.cbsa).catch(() => null)
  const steps: Record<string, NextStep> = await layoffNextSteps(sectors, institutionId, recruit).catch(() => ({}))
  return { steps, region: region.short, home: region.home ? { city: region.home.city, state: region.home.state } : null }
}

export async function LayoffOutreachSection({ ctx, notices, focus, base }: { ctx: WorkspaceContext; notices: Notice[]; focus?: string; base: string }) {
  const shown = notices.slice(0, 12)
  if (!shown.length) return null
  const slug = ctx.institution.slug
  const [ncContacts, outreach, next, offer] = await Promise.all([
    contactsForNotices(shown), outreachForNotices(ctx.institution.id, shown.map((n) => n.id)), nextStepsFor(ctx.institution.id, shown),
    // For the read-only preview only: hiring member employers and no board (the live draft reads the notice's own board).
    ctx.readOnly && ctx.institution.isDemo ? offerContext(ctx.institution.id, null) : Promise.resolve(null),
  ])
  return (
    <section className="space-y-3" aria-labelledby="warn">
      <h2 id="warn" className="text-base font-semibold">Layoffs in your region</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">
        Public layoff filings from the last four months. Reach the company early: one email offers free accounts for its people, introductions to your member employers that are hiring, and the workforce board’s training money. Mark it accepted when they say yes, then give its people seats. We show the people we know there, HR first; you can add your own. You send every email yourself, and we remind you to follow up.
      </p>
      <ul className="space-y-3">
        {shown.map((n) => {
          const mine = outreach.filter((o) => o.warnNoticeId === n.id)
          const offers = mine.filter((o) => o.kind === 'OFFER')
          const own: CompanyContact[] = mine
            .filter((o) => o.kind === 'CONTACT')
            .map((o) => ({ key: `org:${o.id}`, name: o.contactName ?? 'Contact', title: o.contactTitle, email: o.contactEmail, phone: o.contactPhone, linkedin: null, from: 'org', hr: 0 }))
          const ours = ncContacts.get(n.id) ?? []
          const all = [...own, ...ours]
          const sendable = all.filter((c) => c.email).map((c) => ({ key: c.key, label: `${c.name}${c.title ? `, ${c.title}` : ''} (${c.email})` }))
          const due = offers.find((o) => o.due)
          const accepted = mine.find((o) => o.kind === 'ACCEPTED')
          const chip = accepted ? `Accepted ${day(accepted.createdAt)}` : due ? 'Follow up now' : offers.length ? `Contacted ${day(offers[0].createdAt)}` : n.responseId ? 'Sign-up page open' : 'Not reached yet'
          return (
            <li key={n.id} id={`notice-${n.id}`} className="scroll-mt-24 rounded-lg border border-border bg-card p-4">
              <NoticeOutreachDetails
                noticeId={n.id}
                institutionId={ctx.institution.id}
                contacts={all.length}
                open={focus === n.id}
                summary={
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{n.employer}</span>
                    <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      {[[n.county, n.state].filter(Boolean).join(', '), n.employees ? `${n.employees.toLocaleString()} workers` : null, day(n.noticeDate)].filter(Boolean).join(' · ')}
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">{chip}</span>
                    </span>
                  </span>
                }
              >
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">Who to reach at {n.employer}</h3>
                  {all.length ? (
                    <ul className="space-y-2 text-sm">{all.map((c) => <ContactLine key={c.key} c={c} />)}</ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">We do not know anyone there yet. Add the person you know, or send the offer to the company’s HR team.</p>
                  )}
                </div>
                {!ctx.readOnly && <OfferRapidResponseForm slug={slug} noticeId={n.id} contacts={sendable} />}
                {ctx.readOnly && ctx.institution.isDemo && <ReadOnlyOffer draft={rapidResponseDraft({ org: ctx.institution.programBrandName ?? ctx.institution.name, employer: n.employer, contactName: null, contactEmail: null, workers: n.employees, signUpUrl: n.responseId ? `${mainOrigin()}/i/${slug}/rapid/${n.responseId}` : null, sender: null, hiringMembers: offer?.hiringMembers ?? null })} />}
                {offers.length > 0 && !accepted && !ctx.readOnly && <AcceptedButton slug={slug} noticeId={n.id} employer={n.employer} institutionId={ctx.institution.id} />}
                {offers.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {offers.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground">
                          Contacted {day(o.createdAt)}{o.contactName ? ` to ${o.contactName}` : ''} by {o.createdBy.split('@')[0]}
                          {o.doneAt ? ' · followed up' : o.followUpOn ? ` · follow up ${day(o.followUpOn)}` : ''}
                        </span>
                        {!o.doneAt && !ctx.readOnly && <FollowUpDoneButton slug={slug} outreachId={o.id} />}
                      </li>
                    ))}
                  </ul>
                )}
                {n.naicsSector && next?.steps[n.naicsSector] && (
                  <NextStepCard step={next.steps[n.naicsSector]} region={next.region} home={next.home} boardHref={orgBoardHref(slug)} audience="staff" />
                )}
                <p className="text-sm">
                  {n.responseId ? (
                    <a href={`/i/${slug}/rapid/${n.responseId}`} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">Open the sign-up page for these workers</a>
                  ) : (
                    <Link href={`${base}/layoffs?notice=${n.id}#open-seats`} className="font-medium text-primary hover:underline">Give these workers seats and a sign-up page</Link>
                  )}
                  {n.sourceUrl && (
                    <>
                      {' · '}
                      <a href={n.sourceUrl} target="_blank" rel="noreferrer" className="text-muted-foreground underline">The notice</a>
                    </>
                  )}
                </p>
                {!ctx.readOnly && (
                  <details>
                    <summary className="cursor-pointer text-sm font-medium text-primary">Add your own contact</summary>
                    <div className="pt-3"><AddLayoffContactForm slug={slug} noticeId={n.id} /></div>
                  </details>
                )}
              </NoticeOutreachDetails>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
