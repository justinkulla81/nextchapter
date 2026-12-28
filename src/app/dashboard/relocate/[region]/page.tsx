import type { Metadata } from 'next'
import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { getDashboardProfile } from '@/lib/dashboard/get-dashboard-data'
import { captureServerEvent } from '@/lib/posthog/server'
import { regionBoardPath } from '@/lib/regions/regions'
import { boardQuery } from '@/lib/regions/region-board'
import { finishRegionPage, withPayCompare } from '@/lib/regions/region-board-server'
import { regionBySlug } from '@/lib/regions/regions'
import { loadRegionMatch, promptProps, savePromptState } from '@/lib/regions/relocation-prompt-server'
import { isPromptSource, promptStateOf, snoozed } from '@/lib/regions/relocation-prompt'
import { SuggestedRegionView } from '@/components/relocate/SuggestedRegionView'
import { notInterestedInRegion, optInToRegion } from '../actions'

export const metadata: Metadata = { title: 'A region hiring in your field' }
export const dynamic = 'force-dynamic'

// Where a "Suggested on NextChapter" prompt opens (src/lib/regions/relocation-prompt.ts), from the Home note (?s=home) or the Tuesday
// Market Update (?s=email). Members only: a mail scanner following the email link lands on the sign-in page and counts nothing.
//
// Data use per view: the region board's shared snapshot (already held) scored in memory, then the first 5 fitting jobs checked live
// (5 narrow rows, PUBLIC_JOB_LIST_SELECT, no posting text). One small JSON write (the prompt waits a week on Home).
export default async function SuggestedRegionPage({ params, searchParams }: { params: Promise<{ region: string }>; searchParams: Promise<{ s?: string }> }) {
  const [{ region: slug }, sp] = await Promise.all([params, searchParams])
  const region = regionBySlug(slug)
  if (!region) redirect('/dashboard')
  const profile = await getDashboardProfile()
  const found = await loadRegionMatch(profile, region.slug)
  if (!found) redirect('/dashboard')
  const { match, fits, homeCbsa } = found
  const source = isPromptSource(sp.s) ? sp.s : 'home'

  const checked = await finishRegionPage(fits.slice(0, 5)).catch(() => [])
  const { jobs } = withPayCompare(checked.slice(0, 3), region, homeCbsa)

  if (sp.s) {
    after(async () => {
      captureServerEvent(profile.id, 'relocation_prompt_clicked', promptProps(match, source))
      await savePromptState(profile.id, snoozed(promptStateOf(profile.journeyDetails), region.slug)).catch(() => null)
    })
  }

  return (
    <SuggestedRegionView
      match={match}
      source={source}
      jobs={jobs.map((j) => ({ id: j.id, title: j.title, company: j.company, pay: j.pay, payThere: j.payThere ?? null, href: j.href, external: j.external }))}
      boardHref={`${regionBoardPath(region.slug)}${boardQuery({ sort: 'fit', from: homeCbsa })}`}
      newcomersHref={`/i/${match.orgSlug}/newcomers`}
      optIn={optInToRegion.bind(null, region.slug, source)}
      notInterested={notInterestedInRegion.bind(null, region.slug, source)}
    />
  )
}
