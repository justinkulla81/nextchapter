import Link from 'next/link'
import { H2, LINK } from '@/components/seo/SeoPage'
import { PLACES_PATH } from '@/lib/rankings/place-lists'
import { stateName } from '@/lib/seo/states'
import type { PlaceStanding } from '@/lib/rankings/place-standing'
import { areaPlaceStandings, cityPlaceStandings } from '@/lib/rankings/place-lists-data'

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/** An organization or college page's place rankings: where its metro (or state) stands on each list it appears on. */
export function PlaceStandings({ standings, areaName, compact }: { standings: PlaceStanding[]; areaName: string; compact?: boolean }) {
  if (!standings.length) return null
  return (
    <section aria-labelledby="place-rankings" className={compact ? 'mt-10' : 'mt-12'}>
      <h2 id="place-rankings" className={compact ? 'font-display text-xl font-semibold' : H2}>How {areaName} ranks</h2>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Where the area stands on our <Link prefetch={false} href={PLACES_PATH} className={LINK}>place rankings</Link>: data centers, AI money and training, small business incentives, white-collar job losses, layoffs and AI exposure.</p>
      <ul className="mt-4 space-y-2 text-sm">
        {standings.map((s) => (
          <li key={s.slug}>
            <Link prefetch={false} href={s.href} className={LINK}>{s.list}</Link>: <span className="font-semibold">{ordinal(s.rank)}</span> of {s.of} {s.unit} listed <span className="text-muted-foreground">({s.detail})</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Loads and renders an area's place rankings from its counties (city and county pages), or a state's (statewide). Renders nothing when it is on no list. */
export async function AreaPlaceStandings({ state, fips, stateLabel, statewide }: { state: string; fips: string[]; stateLabel: string; statewide?: boolean }) {
  const r = await areaPlaceStandings({ state, fips, statewide }).catch(() => null)
  return r ? <PlaceStandings standings={r.standings} areaName={r.metro ? `the ${r.metro} area` : stateLabel} /> : null
}

/** A job page's place rankings: the job's city's metro when a metro is named for the city, else its state. Remote jobs get none. */
export async function JobPlaceStandings({ city, state }: { city: string | null; state: string }) {
  const r = await cityPlaceStandings(city, state).catch(() => null)
  return r ? <PlaceStandings compact standings={r.standings} areaName={r.metro ? `the ${r.metro} area` : stateName(state)} /> : null
}
