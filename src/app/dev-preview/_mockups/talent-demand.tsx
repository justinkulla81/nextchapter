import { TalentCountPanel } from '@/components/employer-plans/TalentCountPanel'
import { regionDemand, showsDemand, talentCountLine, type TalentCounts } from '@/lib/employer/talent-count'

// A Free member employer's people count (src/lib/employer/talent-count.ts) in its three states, with sample counts (dev only):
// the match count when it can be shown, the region's demand in place of "Fewer than 10", and the widest wording.

const GROUP = [
  ...Array.from({ length: 48 }, () => ({ field: 'Finance' })),
  ...Array.from({ length: 13 }, () => ({ field: 'Operations' })),
  ...Array.from({ length: 4 }, () => ({ field: 'Design' })),
]
const AREA = 'Greater Louisville'

function Panel({ label, c }: { label: string; c: TalentCounts }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <TalentCountPanel line={talentCountLine(c, AREA)} planHref="#" companyId="preview" orgId="preview" count={c.matching} planLabel="Hiring" demand={showsDemand(c)} />
    </div>
  )
}

export function TalentDemandPreview() {
  return (
    <main className="mx-auto max-w-5xl space-y-8 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Employer view › Shared profiles (Free): demand instead of “Fewer than 10”</h1>
      <Panel label="24 match: the count, as before" c={{ matching: 24, moving: 11, hasJobs: true }} />
      <Panel label="4 match, accountant jobs: the region's demand in the field" c={{ matching: 4, moving: 1, hasJobs: true, demand: regionDemand(GROUP, ['Finance']) }} />
      <Panel label="2 match, designer jobs: under 10 in the field and its group, so no number" c={{ matching: 2, moving: 0, hasJobs: true, demand: regionDemand(GROUP.slice(48 + 9), ['Design']) }} />
    </main>
  )
}
