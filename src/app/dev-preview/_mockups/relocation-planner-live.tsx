'use client'

import { PreviewShell } from '@/components/candidate/PreviewShell'
import { PageHeader } from '@/components/candidate/PageHeader'
import { RelocationPlanner } from '@/components/relocate/RelocationPlanner'
import { JobFromAway } from '@/components/relocate/JobFromAway'
import { METROS } from '@/lib/jobs/metro-region'
import { costsFor, pctDiff } from '@/lib/market/area-costs'
import { RELOCATE_PROGRAMS } from '@/lib/relocate/programs'
import { metroTown, programsByMetro, type PlannerPlace } from '@/lib/relocate/planner'
import type { RelocationPlannerData } from '@/lib/relocate/planner-server'

// The built relocation planner (Places for you) with real metros, costs and programs and made-up job counts: the member is a
// VP of Operations in Boston, the partner a registered nurse.

const CBSA_OF_COUNTY = new Map(METROS.flatMap((m) => m.counties.map((f) => [f, m.cbsa] as const)))
const PROGRAMS = programsByMetro(RELOCATE_PROGRAMS, (f) => CBSA_OF_COUNTY.get(f))
const HOME = costsFor({ metroCode: '14460' })!

function places(partner: boolean): PlannerPlace[] {
  return METROS.filter((m) => m.cbsa !== '14460').map((m, i) => {
    const t = metroTown(m.name)
    const to = costsFor({ metroCode: m.cbsa })
    const name = `${t.city}, ${t.st}`
    return {
      cbsa: m.cbsa, name, st: t.st, states: t.states,
      you: Math.round(m.population / 120_000) + ((i * 7) % 11),
      them: partner ? Math.round(m.population / 9_000) : null,
      buys: to?.rpp ? Math.round((HOME.rpp! / to.rpp - 1) * 100) : null,
      rentPct: pctDiff(HOME.rent, to?.rent), homePct: pctDiff(HOME.home, to?.home),
      program: PROGRAMS.get(m.cbsa) ?? null,
      near: t.states.some((s) => ['MA', 'NH', 'VT', 'NY', 'CT', 'RI'].includes(s)),
      searchValue: `${name}|${t.st}`, added: name === 'Louisville, KY' || name === 'Raleigh, NC',
      // Sample stand-out: a share of the 25 newest openings that fit strongly, varied by place.
      strong: Math.min(25, (i * 5) % 13), sampled: 25, employer: ['Atrium Health', 'Humana', 'Red Hat', 'Eli Lilly', 'Ford'][i % 5],
      perOpening: 120 + ((i * 37) % 600),
    }
  })
}

const base = (partner: RelocationPlannerData['partner']): RelocationPlannerData => ({
  homeName: 'Boston, MA', roleLabel: 'Operations leader', places: places(!!partner?.sharesWork), partner,
  cities: [{ name: 'Louisville, KY', state: 'KY' }, { name: 'Raleigh, NC', state: 'NC' }], moveBy: '2027-03', standOut: true,
})

function Live({ data, intro }: { data: RelocationPlannerData; intro: string }) {
  return (
    <PreviewShell place="jobs" entry="market" part="local">
      <PageHeader title="Relocation planner" intro={intro} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Relocation planner sections">
        <a href="#" className="inline-flex h-10 items-center rounded-full bg-ink px-6 text-sm font-semibold text-white">Places for you</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink">Your places</a>
        <a href="#" className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink">Compare job markets</a>
      </div>
      <RelocationPlanner data={data} />
    </PreviewShell>
  )
}

export const RelocationPlannerLiveSolo = () => (
  <Live data={base(null)} intro="Places where your search goes further, ranked from your role, level and pay. Costs are compared with Boston, MA." />
)
export const RelocationPlannerLivePartner = () => (
  <Live
    data={base({ name: 'Jordan', joined: true, sharesWork: true, roleLabel: 'Registered nurse' })}
    intro="Places where you and Jordan could both find work, ranked from what you each do. Costs are compared with Boston, MA."
  />
)
export const RelocationPlannerLiveNoRole = () => <Live data={{ ...base(null), roleLabel: null }} intro="Places where your search goes further, ranked from your role, level and pay." />

// The built job-page help for a job in another city, with sample help and contact.
export const JobFromAwayLive = () => (
  <PreviewShell place="jobs" entry="find">
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">Humana · Louisville, KY · On site</p>
      <h1 className="font-display text-3xl font-semibold text-ink">Director of Operations</h1>
    </div>
    <section className="space-y-3 rounded-2xl border border-border p-5">
      <h2 className="font-display text-xl font-semibold text-ink">What to do next</h2>
      <p className="text-base font-semibold text-ink">Apply this week.</p>
      <p className="text-sm text-muted-foreground">It was posted two days ago, and early applicants are read first.</p>
      <JobFromAway
        help={{
          city: 'Louisville', st: 'KY', homeName: 'Boston, MA', moveBy: '2027-03',
          help: [
            { name: 'Live in Lou', href: '/rankings/cities-that-pay-you-to-move/live-in-lou', what: 'a local job board for newcomers and volunteer City Champs', external: false },
            { name: 'KentuckianaWorks', href: '/workforce-boards/kentucky/kentuckianaworks', what: "the area's workforce board, with free job-search help at its American Job Centers, open to people moving in", external: false },
          ],
          contact: { name: 'Dana Whitfield', email: 'dana@example.com', title: 'Talent acquisition partner' },
          job: { id: 'preview', title: 'Director of Operations', company: 'Humana' },
        }}
      />
    </section>
  </PreviewShell>
)
