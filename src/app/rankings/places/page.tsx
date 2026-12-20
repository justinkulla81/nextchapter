import type { Metadata } from 'next'
import Link from 'next/link'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { RANKINGS_HERO } from '@/lib/rankings/art'
import { PLACE_LISTS, PLACES_PATH, placeListPath } from '@/lib/rankings/place-lists'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'

// The place rankings hub: who courts data centers, AI money and talent and small businesses, who pays for AI training, and where
// white-collar work is shrinking, being laid off or most exposed to AI. No database read.

export const dynamic = 'force-static'

const TITLE = 'Places ranked: data centers, AI investment, small business incentives, layoffs and AI risk'
const DESC = 'Which states and cities court data centers, fund AI innovation, attract AI talent, help small businesses and pay for AI retraining, and which are losing white-collar jobs, hit by layoffs or most exposed to AI.'

export const metadata: Metadata = {
  title: titleMeta(TITLE),
  description: DESC,
  alternates: { canonical: PLACES_PATH },
  openGraph: { title: TITLE, description: DESC, url: `${SITE_URL}${PLACES_PATH}`, type: 'website' },
}

export default function PlaceRankings() {
  const programs = PLACE_LISTS.filter((l) => l.kind !== 'metric')
  const metrics = PLACE_LISTS.filter((l) => l.kind === 'metric')
  const list = (ls: typeof PLACE_LISTS) => (
    <ul className="mt-3 space-y-3">
      {ls.map((l) => <li key={l.slug}><Link prefetch={false} href={placeListPath(l.slug)} className={`${LINK} font-medium`}>{l.h1}</Link><p className="text-sm text-muted-foreground">{l.what}</p></li>)}
    </ul>
  )
  return (
    <SeoPage
      look="scene"
      calm
      hero={RANKINGS_HERO}
      trail={[{ name: 'Rankings', path: '/rankings' }, { name: 'Places', path: PLACES_PATH }]}
      h1="Places ranked on what they offer, and on where work is changing"
      lede="Where states and cities put money to attract employers, AI work and small businesses, where the employers hiring new graduates are based, and where white-collar jobs are shrinking, being cut or most exposed to AI."
    >
      <section aria-labelledby="offer"><h2 id="offer" className={H2}>What places offer</h2>{list(programs)}</section>
      <section aria-labelledby="change"><h2 id="change" className={H2}>Where white-collar work is changing</h2>{list(metrics)}</section>
    </SeoPage>
  )
}
