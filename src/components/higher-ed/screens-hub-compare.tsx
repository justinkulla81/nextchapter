// Talent Hub › Market › Compare with peers (owner, 2026-12-10): the organization's metro against metros like it on jobs, layoffs,
// pay, talent and business attraction, retraining and reinvestment; who can move each figure; what peers do that it does not;
// what is new at the peers; and the open grants and RFPs tied to those benefits, to take to the state, county or city.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { loadPeerCompare, WIOA_YEARS, type PeerCompareData } from '@/lib/workforce/peer-compare-data'
import type { InstitutionOrgType } from '@prisma/client'
import {
  CONTROL_LABEL, INCENTIVE_KIND_LABEL, PLACE_CATEGORY_LABEL, TOPICS, liveIncentives, livePlaces, actionsFor, compareRows, fmtMoney, newAtPeers, shortName,
  type CompareRow, type Control, type PeerArea, type PlaceCategory, type Standing, type TopicKey,
} from '@/lib/workforce/peer-compare'
import { EmptyState } from '@/components/ui/empty-state'
import { AddMetroPeerForm, PeerLink, RemoveMetroPeerButton, ResetMetroPeersButton } from './MetroPeerControls'
import Link from 'next/link'
import { BarChart3, MapPin } from 'lucide-react'

type Props = { ctx: WorkspaceContext; searchParams: object; base: string }

const dayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const NEW_DAYS = 30

const STANDING: Record<Standing, { text: (r: CompareRow) => string; cls: string }> = {
  ahead: { text: (r) => (r.rank === 1 ? `Best of ${r.of}` : `${ordinal(r.rank as number)} of ${r.of}`), cls: 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100' },
  middle: { text: (r) => `${ordinal(r.rank as number)} of ${r.of}`, cls: 'bg-muted text-foreground' },
  behind: { text: (r) => `${ordinal(r.rank as number)} of ${r.of}`, cls: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100' },
  unknown: { text: () => 'Not enough data', cls: 'text-muted-foreground' },
  reference: { text: () => 'For context', cls: 'text-muted-foreground' },
}
const CONTROL_CLS: Record<Control, string> = {
  yours: 'text-foreground font-medium',
  partly: 'text-foreground',
  state: 'text-muted-foreground',
  market: 'text-muted-foreground',
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

function Section({ id, title, intro, tone, children }: { id: string; title: string; intro?: string; tone?: 'act' | 'ref'; children: React.ReactNode }) {
  return (
    <section aria-label={title} id={id} className={tone === 'act' ? 'space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900 dark:bg-amber-950/30' : 'space-y-3'}>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {intro && <p className="max-w-3xl text-sm text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  )
}

function NotCollected({ children }: { children: React.ReactNode }) {
  return <p className="max-w-3xl rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground"><span className="font-medium">Not yet collected.</span> {children}</p>
}

function TopicTable({ rows, own, peers, title }: { rows: CompareRow[]; own: PeerArea; peers: PeerArea[]; title: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{title}: you and your peers</caption>
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Figure</th>
            <th scope="col" className="px-3 py-2 font-medium text-foreground">{shortName(own.stat)} (you)</th>
            {peers.map((p) => <th key={p.stat.cbsa} scope="col" className="px-3 py-2 font-medium">{shortName(p.stat)}, {p.stat.st}</th>)}
            <th scope="col" className="px-3 py-2 font-medium">Where you stand</th>
            <th scope="col" className="px-3 py-2 font-medium">Who moves it</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.measure.key} className="border-t border-border align-top">
              <th scope="row" className="px-3 py-2 font-normal">
                <span className="block">{r.measure.label}</span>
                <span className="block text-xs text-muted-foreground">{r.measure.why}</span>
              </th>
              <td className="px-3 py-2 font-semibold tabular-nums">{r.own == null ? '—' : r.measure.show(r.own)}</td>
              {r.peers.map((v, i) => (
                <td key={peers[i].stat.cbsa} className={`px-3 py-2 tabular-nums ${r.bestPeer === i ? 'font-semibold' : ''}`}>{v == null ? '—' : r.measure.show(v)}</td>
              ))}
              <td className="px-3 py-2"><span className={`inline-block rounded px-2 py-0.5 text-xs ${STANDING[r.standing].cls}`}>{STANDING[r.standing].text(r)}</span></td>
              <td className={`px-3 py-2 text-xs ${CONTROL_CLS[r.measure.control]}`}>{CONTROL_LABEL[r.measure.control]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Each metro's local business incentives, then each state's, every one linked to the page it was read on. */
function IncentiveLists({ own, peers, ev }: { own: PeerArea; peers: PeerArea[]; ev: Record<string, unknown> }) {
  const areas = [own, ...peers]
  const local = areas.flatMap((a) => liveIncentives(a.incentives?.local ?? []).map((i) => ({ ...i, metro: a === own ? 'You' : shortName(a.stat) })))
  const states = [...new Set(areas.map((a) => a.stat.st))]
  return (
    <div className="space-y-3">
      {local.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium">What each city, county and regional partner offers employers</h3>
          <ul className="space-y-1 text-sm">
            {local.map((i, n) => (
              <li key={`${i.metro}-${n}`}>
                <span className="text-muted-foreground">{i.metro}:</span>{' '}
                {i.url ? <PeerLink href={i.url} event="peer_compare_incentive_opened" properties={{ ...ev, cbsa: i.cbsa, kind: i.kind, level: i.level }}>{i.name}</PeerLink> : i.name}
                {i.gives ? `, ${i.gives.replace(/\.$/, '')}` : ''}
                {i.maxValue ? ` (up to ${fmtMoney(i.maxValue)})` : ''}
                <span className="text-xs text-muted-foreground"> · {INCENTIVE_KIND_LABEL[i.kind]}{i.verified ? '' : ' · not confirmed on the official page'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {areas.some((a) => a.incentives?.state.length) && <details>
        <summary className="cursor-pointer text-sm font-medium">State programs for employers ({states.join(', ')})</summary>
        <ul className="mt-2 space-y-1 text-sm">
          {states.flatMap((st) => liveIncentives(areas.find((a) => a.stat.st === st)?.incentives?.state ?? []).map((i, n) => (
            <li key={`${st}-${n}`}>
              <span className="text-muted-foreground">{st}:</span>{' '}
              {i.url ? <PeerLink href={i.url} event="peer_compare_incentive_opened" properties={{ ...ev, state: st, kind: i.kind, level: 'STATE' }}>{i.name}</PeerLink> : i.name}
              {i.gives ? `, ${i.gives.replace(/\.$/, '')}` : ''}
              {i.maxValue ? ` (up to ${fmtMoney(i.maxValue)})` : ''}
            </li>
          )))}
        </ul>
      </details>}
    </div>
  )
}

/** Each metro's programs from the place research in some categories, then each state's, every one linked to its source. */
function PlaceLists({ own, peers, ev, cats, localTitle, stateTitle, missingWhat }: { own: PeerArea; peers: PeerArea[]; ev: Record<string, unknown>; cats: PlaceCategory[]; localTitle: string; stateTitle: string; missingWhat: string }) {
  const areas = [own, ...peers]
  const name = (a: PeerArea) => (a === own ? 'You' : shortName(a.stat))
  const local = areas.flatMap((a) => livePlaces(a.places?.local ?? [], cats).map((p) => ({ ...p, metro: name(a) })))
  const states = [...new Set(areas.map((a) => a.stat.st))]
  const stateRows = states.flatMap((st) => livePlaces(areas.find((a) => a.stat.st === st)?.places?.state ?? [], cats))
  const missing = areas.filter((a) => !a.places?.localResearched).map((a) => (a === own ? 'your metro' : shortName(a.stat)))
  const line = (p: (typeof local)[number] | (typeof stateRows)[number], key: string, who: string) => (
    <li key={key}>
      <span className="text-muted-foreground">{who}:</span>{' '}
      <PeerLink href={p.url} event="peer_compare_place_program_opened" properties={{ ...ev, category: p.category, scope: p.scope, cbsa: p.cbsa, state: p.state }}>{p.name}</PeerLink>
      {p.gives ? `, ${p.gives.replace(/\.$/, '')}` : ''}
      {p.dollars ? ` (${fmtMoney(p.dollars)})` : ''}
      <span className="text-xs text-muted-foreground"> · {PLACE_CATEGORY_LABEL[p.category]}{p.status === 'ANNOUNCED' ? ' · announced' : ''}{p.verified ? '' : ' · not confirmed on the official page'}</span>
    </li>
  )
  return (
    <div className="space-y-3">
      {local.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-sm font-medium">{localTitle}</h3>
          <ul className="space-y-1 text-sm">{local.map((p, n) => line(p, `${p.metro}-${n}`, p.metro))}</ul>
        </div>
      )}
      {stateRows.length > 0 && <details>
        <summary className="cursor-pointer text-sm font-medium">{stateTitle} ({states.join(', ')})</summary>
        <ul className="mt-2 space-y-1 text-sm">{stateRows.map((p, n) => line(p, `${p.state}-${n}`, p.state))}</ul>
      </details>}
      {missing.length > 0 && <NotCollected>{missingWhat} for {missing.join(', ')}. The research covers the 60 largest metros.</NotCollected>}
    </div>
  )
}

export async function HubCompare({ ctx }: Props) {
  const inst = await prisma.institution.findUniqueOrThrow({ where: { id: ctx.institution.id }, select: { profile: true, enabledFeatures: true } })
  const data = await loadPeerCompare(inst)
  if ('missing' in data) {
    return data.missing === 'region'
      ? <EmptyState icon={MapPin} title="Set your region to compare" description="We compare your metro with metros like it. Set your city on Reports › Kept in region, and this page fills in." />
      : <EmptyState icon={BarChart3} title="The metro figures are being built" description="They rebuild within the hour. Come back shortly." />
  }
  return <PeerCompareView data={data} slug={ctx.institution.slug} orgType={ctx.institution.orgType} institutionId={ctx.institution.id} readOnly={ctx.readOnly} />
}

/** The comparison itself, from loaded data (also rendered by the dev preview). */
export function PeerCompareView({ data, slug, orgType, institutionId, readOnly }: { data: PeerCompareData; slug: string; orgType: InstitutionOrgType; institutionId: string; readOnly: boolean }) {
  const { own, peers } = data
  const rows = compareRows(own, peers)
  const actions = actionsFor(own, peers, rows)
  const since = new Date(data.readAt.getTime() - NEW_DAYS * 86_400_000)
  const fresh = newAtPeers(peers, since, 10)
  const ev = { institutionId: institutionId, ownCbsa: own.stat.cbsa }
  const businessHref = `${orgBasePath(slug, orgType)}/business/incentives`
  const byTopic = (t: TopicKey) => rows.filter((r) => r.measure.topic === t)
  const ranked = rows.filter((r) => r.standing !== 'reference').length
  const ahead = rows.filter((r) => r.standing === 'ahead').length

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">How {own.stat.name} compares with metros like it</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {data.chosen ? 'The metros you chose.' : 'Suggested peers: the metros closest to yours in size, professional pay and share of white-collar jobs.'}{' '}
          You lead on {ahead} of {ranked} ranked figures{actions.length ? `, and your peers do ${actions.length} ${actions.length === 1 ? 'thing' : 'things'} you could do too` : ''}. Each figure says who can move it: you, you in part, the state, or the market.
        </p>
        <p className="text-sm"><span className="text-muted-foreground">Compared with:</span> {peers.map((p) => `${shortName(p.stat)}, ${p.stat.st}`).join(' · ')}</p>
        {!readOnly && (
          <details className="max-w-3xl">
            <summary className="cursor-pointer text-sm font-medium">Change the metros you compare with</summary>
            <div className="mt-3 space-y-3">
              <ul className="space-y-2 text-sm" aria-label="Metros compared">
                {peers.map((p) => (
                  <li key={p.stat.cbsa} className="flex flex-wrap items-center gap-3">
                    <span>{p.stat.name}, {p.stat.states}</span>
                    {peers.length > 1 && <RemoveMetroPeerButton slug={slug} cbsa={p.stat.cbsa} name={p.stat.name} />}
                  </li>
                ))}
              </ul>
              <AddMetroPeerForm slug={slug} names={data.options.map((o) => o.name)} />
              {data.chosen && <ResetMetroPeersButton slug={slug} />}
              <p className="text-xs text-muted-foreground">The Monday email tells you when these metros announce something new.</p>
            </div>
          </details>
        )}
      </div>

      <Section id="do-differently" title="What you could do differently" intro="Where you trail a peer on something you or your partners can move, what that peer does." tone="act">
        {actions.length ? (
          <ul className="space-y-3">
            {actions.map((a) => (
              <li key={a.key} className="text-sm">
                <span className="mr-2 inline-block rounded bg-background px-2 py-0.5 text-xs">{CONTROL_LABEL[a.control]}</span>
                {a.text}
                {a.example && <> {' '}<PeerLink href={a.example.url} event="peer_compare_example_opened" properties={{ ...ev, key: a.key }}>See {a.example.label}</PeerLink></>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">You match or lead these peers on every figure you can move. Add a larger or faster-growing metro to see what it does.</p>
        )}
      </Section>

      {TOPICS.map((t) => (
        <Section key={t.key} id={`topic-${t.key}`} title={t.label} intro={t.intro}>
          <TopicTable rows={byTopic(t.key)} own={own} peers={peers} title={t.label} />
          {t.key === 'talent' && (() => {
            const progs = [own, ...peers].flatMap((a) => a.programs.filter((p) => p.status !== 'closed').map((p) => ({ ...p, metro: a === own ? 'You' : shortName(a.stat) })))
            return progs.length ? (
              <ul className="space-y-1 text-sm">
                {progs.map((p) => <li key={p.url + p.metro}><span className="text-muted-foreground">{p.metro}:</span> <PeerLink href={p.url} event="peer_compare_program_opened" properties={{ ...ev, program: p.name }}>{p.name}</PeerLink>, {p.pays}</li>)}
              </ul>
            ) : null
          })()}
          {t.key === 'business' && (
            <>
              {(() => {
                const dcs = [own, ...peers].flatMap((a) => a.dataCenters.slice(0, 3).map((s) => ({ ...s, metro: a === own ? 'You' : shortName(a.stat) })))
                return dcs.length ? (
                  <div className="space-y-1">
                    <h3 className="text-sm font-medium">Data center and large investment projects</h3>
                    <ul className="space-y-1 text-sm">
                      {dcs.map((s) => <li key={s.url + s.metro}><span className="text-muted-foreground">{s.metro}:</span> <PeerLink href={s.url} event="peer_compare_project_opened" properties={{ ...ev, metro: s.metro }}>{s.title}</PeerLink></li>)}
                    </ul>
                    <p className="text-xs text-muted-foreground">A project like these is the moment to ask for a community benefits agreement: local hiring, training money and a pipeline from your job centers.</p>
                  </div>
                ) : null
              })()}
              <IncentiveLists own={own} peers={peers} ev={ev} />
              <PlaceLists own={own} peers={peers} ev={ev} cats={['SMALL_BUSINESS', 'DATA_CENTER']} localTitle="Small business incentives and data center deals, by metro" stateTitle="State small business programs and data center incentives" missingWhat="Small business incentives" />
              {(() => {
                const missing = [own, ...peers].filter((a) => !a.incentives?.localResearched).map((a) => (a === own ? 'your metro' : shortName(a.stat)))
                return missing.length ? <NotCollected>Local incentive programs for {missing.join(', ')}.</NotCollected> : null
              })()}
              <p className="text-xs text-muted-foreground">Add or correct your own incentives in <Link href={businessHref} className="underline">Business Hub › Incentives and costs</Link>.</p>
            </>
          )}
          {t.key === 'ai' && (
            <PlaceLists own={own} peers={peers} ev={ev} cats={['AI_FUNDING', 'AI_TALENT', 'AI_RETRAINING']} localTitle="AI money, AI talent programs and AI training for workers, by metro" stateTitle="State AI funds and AI training programs" missingWhat="Local AI funds, talent programs and training" />
          )}
          {t.key === 'retraining' && (
            <NotCollected>WIOA results for each local board. DOL publishes them by state; the state figures stand in ({WIOA_YEARS.performance}, July 2024 to June 2025).</NotCollected>
          )}
          {t.key === 'reinvest' && (
            <>
              {(() => {
                const big = peers.flatMap((p) => p.initiatives.filter((i) => i.level !== 'STATE' && i.dollars).map((i) => ({ ...i, metro: shortName(p.stat) }))).filter((i, n, all) => all.findIndex((x) => x.id === i.id) === n).sort((a, b) => (b.dollars ?? 0) - (a.dollars ?? 0)).slice(0, 6)
                return big.length ? (
                  <div className="space-y-1">
                    <h3 className="text-sm font-medium">The largest local investments at your peers</h3>
                    <ul className="space-y-1 text-sm">
                      {big.map((i) => <li key={i.id}><span className="text-muted-foreground">{i.metro}:</span> <PeerLink href={i.sourceUrl} event="peer_compare_initiative_opened" properties={{ ...ev, initiativeId: i.id }}>{i.name}</PeerLink>, {fmtMoney(i.dollars as number)}</li>)}
                    </ul>
                  </div>
                ) : null
              })()}
              {data.stateInitiatives.length > 0 && (
                <div className="space-y-1">
                  <h3 className="text-sm font-medium">What your peers&apos; states put in</h3>
                  <ul className="space-y-1 text-sm">
                    {data.stateInitiatives.map((i) => <li key={i.id}><span className="text-muted-foreground">{i.state}:</span> <PeerLink href={i.sourceUrl} event="peer_compare_initiative_opened" properties={{ ...ev, initiativeId: i.id }}>{i.name}</PeerLink>{i.dollars ? `, ${fmtMoney(i.dollars)}` : ''}</li>)}
                  </ul>
                </div>
              )}
              <NotCollected>Each board&apos;s own budget and how much of it goes to training. The figures here are money announced in public.</NotCollected>
            </>
          )}
        </Section>
      ))}

      <Section id="new-at-peers" title={`New at your peers in the last ${NEW_DAYS} days`} intro="Initiatives and projects our research found at the metros you compare with. The Monday email lists them as they come in.">
        {fresh.length ? (
          <ul className="space-y-2 text-sm">
            {fresh.map((f) => {
              const url = 'sourceUrl' in f.item ? f.item.sourceUrl : f.item.url
              const label = 'name' in f.item ? f.item.name : f.item.title
              const dollars = 'dollars' in f.item && f.item.dollars ? `, ${fmtMoney(f.item.dollars)}` : ''
              return (
                <li key={url + label}>
                  <span className="text-muted-foreground">{f.peer}, {f.kind === 'dataCenter' ? 'project' : 'initiative'}:</span>{' '}
                  <PeerLink href={url} event="peer_compare_new_opened" properties={{ ...ev, kind: f.kind }}>{label}</PeerLink>{dollars}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing new at these metros in the last {NEW_DAYS} days.</p>
        )}
      </Section>

      <Section id="rfps" title="Grants and RFPs to take to your state, county or city" intro="Open money tied to these benefits. Apply where you are eligible; where you are not, take it to your state, county or city as a way to pay for what your peers already do.">
        {data.rfps.length ? (
          <ul className="space-y-2 text-sm">
            {data.rfps.map((o) => (
              <li key={o.id}>
                <PeerLink href={o.url} event="peer_compare_rfp_opened" properties={{ ...ev, opportunityId: o.id, topic: o.topic }}>{o.title}</PeerLink>
                <span className="text-muted-foreground"> · {o.agency}{o.scope === 'state' ? ` · ${own.stat.st} applicants` : ' · nationwide'}{o.awardCeiling ? ` · up to ${fmtMoney(o.awardCeiling)}` : ''}{o.closesAt ? ` · closes ${dayFmt.format(o.closesAt)}` : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No open grants tied to these benefits right now. New ones appear here as they are posted.</p>
        )}
        {data.bids.length > 0 && (
          <div className="space-y-1">
            <h3 className="text-sm font-medium">What boards here and at your peers are buying</h3>
            <ul className="space-y-1 text-sm">
              {data.bids.map((b) => (
                <li key={b.id}><span className="text-muted-foreground">{b.metro}:</span> <PeerLink href={b.url} event="peer_compare_bid_opened" properties={{ ...ev, bidId: b.id, own: b.own }}>{b.title}</PeerLink>{b.deadline ? <span className="text-muted-foreground"> · due {dayFmt.format(b.deadline)}</span> : null}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">More open grants for your organization: <Link href={`${orgBasePath(slug, orgType)}/workforce-hub/opportunities`} className="underline">Workforce Hub › Funding</Link>.</p>
      </Section>

      <p className="text-xs text-muted-foreground">
        Metro figures built {dayFmt.format(new Date(data.builtAt))} from Census, BLS, County Health Rankings and the NextChapter job board. WIOA money: {WIOA_YEARS.allotments} allotments (Federal Register, 2026-04-28). WIOA results: DOL ETA, {WIOA_YEARS.performance}. Initiatives and projects: NextChapter research, each linked to its source.
      </p>
    </div>
  )
}
