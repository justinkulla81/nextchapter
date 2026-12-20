'use client'

import { PreviewShell } from '@/components/candidate/PreviewShell'
import { PageHeader } from '@/components/candidate/PageHeader'
import { RelocationPlanner } from '@/components/relocate/RelocationPlanner'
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
      searchValue: `${name}|${t.st}`, added: false,
    }
  })
}

const base = (partner: RelocationPlannerData['partner']): RelocationPlannerData => ({
  homeName: 'Boston, MA', roleLabel: 'Operations leader', places: places(!!partner?.sharesWork), partner,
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
