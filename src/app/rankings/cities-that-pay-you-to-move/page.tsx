import { RelocateOpenBox } from '@/components/relocate/RelocateOpenBox'
import type { Metadata } from 'next'
import Link from 'next/link'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { RelocateTable, type RelocateRow } from '@/components/relocate/RelocateTable'
import { RANKINGS_HERO } from '@/lib/rankings/art'
import { functionLabelFor } from '@/lib/jobs/job-functions'
import { RELOCATE_PROGRAMS, STATUS_LABEL, TRACK_LABEL, paysToMove } from '@/lib/relocate/programs'
import { LIST_PATH, WEIGHTS, moneyLabel, moneyOf, placePath, rankPlaces, sizeLabel } from '@/lib/relocate/score'
import { getRelocateSnapshot } from '@/lib/relocate/store'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'

export const revalidate = 21600 // 6 hours: the snapshot changes monthly

const TITLE = 'Cities that pay you to move, and cities recruiting newcomers, ranked'
const DESC = `${RELOCATE_PROGRAMS.filter(paysToMove).length} US places that pay people to move there and ${RELOCATE_PROGRAMS.filter((p) => !paysToMove(p)).length} that recruit newcomers in other ways, ranked on the money, open jobs, cost of living, remote work and the local job market.`

export const metadata: Metadata = {
  title: titleMeta(TITLE),
  description: DESC,
  alternates: { canonical: LIST_PATH },
  openGraph: { title: TITLE, description: DESC, url: `${SITE_URL}${LIST_PATH}`, type: 'website' },
}

const monthYear = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function CitiesThatPayYouToMove() {
  const snapshot = await getRelocateSnapshot()
  const ranked = rankPlaces(snapshot)
  const rows: RelocateRow[] = ranked.map(({ rank, score, program: p, area, openingsPer1k }) => ({
    slug: p.slug,
    href: placePath(p.slug),
    rank,
    score,
    place: p.place,
    st: p.st,
    size: sizeLabel(area),
    population: area?.population ?? null,
    program: p.program,
    status: STATUS_LABEL[p.status],
    statusKey: p.status,
    money: moneyOf(p),
    moneyLabel: moneyLabel(p),
    perks: p.perks ?? [p.pays],
    who: p.tracks.map((t) => TRACK_LABEL[t]).join(', '),
    openings: area ? area.openings : null,
    per1k: openingsPer1k,
    topJobs: (area?.topJobs ?? []).slice(0, 3).map((j) => functionLabelFor(j.label) ?? j.label).join(', '),
    industries: (area?.topIndustries ?? []).map((i) => i.label).join(', '),
    flexShare: area?.flexShare ?? null,
    rpp: area?.rpp ?? null,
    similar: (area?.similar ?? []).slice(0, 2).join('; '),
  }))
  const paying = RELOCATE_PROGRAMS.filter(paysToMove)
  const open = paying.filter((p) => p.status === 'open').length
  const recruiting = RELOCATE_PROGRAMS.length - paying.length
  const top = ranked[0]
  const biggest = [...RELOCATE_PROGRAMS].filter((p) => p.status !== 'closed').sort((a, b) => moneyOf(b) - moneyOf(a))[0]
  const remote = paying.filter((p) => p.tracks.includes('remote')).length
  return (
    <SeoPage
      look="scene"
      calm
      boxFirst
      box={<RelocateOpenBox places={Object.fromEntries(RELOCATE_PROGRAMS.map((p) => [p.slug, { name: `${p.place}, ${p.st}`, href: placePath(p.slug) }]))} />}
      hero={RANKINGS_HERO}
      trail={[{ name: 'Rankings', path: '/rankings' }, { name: 'Cities that pay you to move', path: LIST_PATH }]}
      h1="Cities that pay you to move, and cities recruiting newcomers"
      lede={<>{paying.length} places in the US pay people to move there, {open} of them taking applications now, and {recruiting} more run a public program to recruit newcomers without a set cash payment: a relocation concierge, a local job board, people to show you around. We rank each one on the money (which counts most) and on what you would find when you got there: open jobs, cost of living, remote work and the local job market.{snapshot ? ` Job figures from ${monthYear(snapshot.builtAt)}.` : ''}</>}
      jsonLd={[{
        '@context': 'https://schema.org', '@type': 'ItemList', name: TITLE, url: `${SITE_URL}${LIST_PATH}`, numberOfItems: ranked.length,
        itemListElement: ranked.map((r) => ({ '@type': 'ListItem', position: r.rank, name: `${r.program.place}, ${r.program.st}`, url: `${SITE_URL}${placePath(r.program.slug)}` })),
      }]}
    >
      <section aria-labelledby="list">
        <h2 id="list" className={H2}>The ranking</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          {top ? <>{top.program.place}, {top.program.st} ranks first with a score of {top.score} out of 100. </> : null}
          The most money from a program not closed: {biggest.place}, {biggest.st} ({moneyLabel(biggest)}). {remote} of the paying programs are for people who keep a remote job; the rest pay people who take a local job, move back home or leave the military. Sort by money to move to see the paying places first. Open a place to see how your résumé fits its open jobs.
        </p>
        <RelocateTable rows={rows} />
      </section>

      <section aria-labelledby="method">
        <h2 id="method" className={H2}>How we score them</h2>
        <p className="mt-2 max-w-3xl text-sm">Each place gets a score from 0 to 100: a weighted average of six parts, each ranked against the other places on this list. Where we have no figure for a place, that part counts as the middle of the list, so a missing number neither lifts nor buries it.</p>
        <ul className="mt-3 max-w-3xl list-disc space-y-1 pl-5 text-sm">
          {Object.values(WEIGHTS).map((w) => <li key={w.label}><span className="font-medium text-navy">{w.label} ({w.weight}%).</span> {w.what}</li>)}
        </ul>
        <p className="mt-3 max-w-3xl text-sm">A place is measured as its metro area where it has one, else as its county. Open jobs are the openings we verify on employer career sites, rebuilt every month. Industries are private-sector jobs from the Bureau of Labor Statistics (QCEW); population from the Census Bureau; prices from the Bureau of Economic Analysis. &ldquo;Similar to&rdquo; names the metro areas closest in size, prices, pay and the share of professional jobs.</p>
        <p className="mt-3 max-w-3xl text-sm">Programs change their amounts and close without notice. We list a program as open only where its own page said so when we checked; &ldquo;not confirmed open&rdquo; means its page did not say, and &ldquo;closed for now&rdquo; means its page says it is not taking applications (it stays on the list, last on that part of the score, because these programs often reopen). The perks are every one the program page lists, in its words. Check the program&rsquo;s page before you plan a move. A place that pays nothing is listed when it runs a named, public program to recruit people from elsewhere. Employer signing bonuses and first-time home buyer help are not on this list. State programs are counted in <Link prefetch={false} href="/rankings/states-with-the-most-relocation-incentives" className={LINK}>states with the most relocation incentives</Link>.</p>
      </section>
    </SeoPage>
  )
}
