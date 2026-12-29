// Preview of "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts) with sample data and no database:
//   http://localhost:3000/dev-preview/relocation-prompts              the Home note a member who would move gets
//   http://localhost:3000/dev-preview/relocation-prompts?view=page    the page it opens (/dashboard/relocate/<region>)
//   http://localhost:3000/dev-preview/relocation-prompts?view=email   the line in the Tuesday Market Update
//   http://localhost:3000/dev-preview/relocation-prompts?view=portal  the organization's Campaign report section (the demo's sample figures)

import { HomeNote } from '@/components/candidate/HomeNote'
import { SuggestedRegionView } from '@/components/relocate/SuggestedRegionView'
import { SuggestedSectionView } from '@/components/relocate/SuggestedPromptPreview'
import MarketDigestCandidateEmail from '@/emails/market-digest-candidate'
import { SAMPLE_MATCH, SAMPLE_SUGGESTED, payLine, promptCopy, promptTitle } from '@/lib/regions/relocation-prompt'
import { suggestedSection } from '@/lib/workforce/edo-reports'

// Sample rows only.
const JOBS = [
  { id: 'j1', title: 'Senior Financial Analyst', company: 'Sample Health Partners', pay: '$85k–$105k', payThere: 'Like $95k–$117k in Chicago', href: '#', external: false },
  { id: 'j2', title: 'Accounting Manager', company: 'Riverbend Logistics Co.', pay: '$95k–$120k', payThere: 'Like $106k–$134k in Chicago', href: '#', external: false },
  { id: 'j3', title: 'FP&A Manager', company: 'Keystone Mutual Insurance', pay: null, payThere: null, href: '#', external: true },
]

async function noop() {
  'use server'
  return { ok: true }
}
async function optIn() {
  'use server'
  return { ok: true as const, next: '/dev-preview/relocation-prompts' }
}

export default async function Preview({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams
  if (view === 'page') {
    return (
      <main className="mx-auto max-w-5xl p-8">
        <SuggestedRegionView match={SAMPLE_MATCH} source="home" jobs={JOBS} boardHref="#" newcomersHref="#" optIn={optIn} notInterested={noop} preview />
      </main>
    )
  }
  if (view === 'email') {
    return (
      <MarketDigestCandidateEmail
        firstName="Jordan"
        introCopy={null}
        openRolesLabel="director-level Operations roles in Illinois"
        openRoles={1840}
        openRolesInIndustry={212}
        blsYoyChangePct={-1.4}
        nuggetTitle={null}
        nuggetUrl={null}
        nuggetSummary={null}
        relocation={{ title: promptTitle(SAMPLE_MATCH), text: `${payLine(SAMPLE_MATCH)} ${SAMPLE_MATCH.orgName} helps people who move there.`, url: '#' }}
        dashboardUrl="#"
        unsubscribeUrl="#"
      />
    )
  }
  if (view === 'portal') {
    return (
      <main className="mx-auto max-w-5xl space-y-6 p-8">
        <div>
          <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">One Louisville · Reports › Campaign report</p>
          <h2 className="text-2xl font-semibold">December 2026</h2>
        </div>
        <SuggestedSectionView {...suggestedSection({ counts: SAMPLE_SUGGESTED, sample: true })} orgName="One Louisville" town="Louisville" regionName="Greater Louisville" open />
      </main>
    )
  }
  const copy = promptCopy(SAMPLE_MATCH, 'home')
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-8">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Hello, Jordan · Week 6 of your search</p>
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">NextChapter&apos;s goal is to get you a job. Let&apos;s go!</h1>
      </header>
      <HomeNote
        kind="relocation_prompt"
        variant="paper"
        title={copy.title}
        why={copy.why}
        startLabel={copy.startLabel}
        startHref="/dev-preview/relocation-prompts?view=page"
        whyDetail={copy.whyDetail}
        onNotNow={noop}
        alsoDismiss={{ label: copy.notInterestedLabel, action: noop }}
      />
    </main>
  )
}
