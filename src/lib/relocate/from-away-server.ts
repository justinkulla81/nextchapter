import 'server-only'
import placeCounty from '@/lib/workforce/data/place-county.json'
import { placeKeys } from '@/lib/workforce/places'
import { pickBoard } from '@/lib/workforce/match'
import { getStateBoards } from '@/lib/seo/workforce-pages'
import { getStateCounties } from '@/lib/places/places'
import { stateSlug } from '@/lib/seo/states'
import { feedPlace } from '@/lib/jobs/feed-place'
import { metroPlace, METROS } from '@/lib/jobs/metro-region'
import { statesFromLocation } from '@/lib/pay/market-pay'
import { stateCode } from '@/lib/pivots/load'
import { readSearchExpansion } from '@/lib/profile/search-expansion'
import { getAreaCatalog } from '@/lib/careers/local-pay-server'
import { resolveArea } from '@/lib/careers/area'
import { costsFor } from '@/lib/market/area-costs'
import type { JobContacts } from '@/lib/jobs/job-contacts'
import { RELOCATE_PROGRAMS } from './programs'
import { homeLabel, programsByMetro } from './planner'
import type { FromAwayHelp, LocalHelp } from './from-away'

// Who can help locally when applying from out of town, and whether a job is out of town for a member at all. Reads are
// the state's workforce boards and counties, each already held a day and shared across pages (getStateBoards,
// getStateCounties): one state's ~20 narrow board rows and its county names, read once a day per state, not per view.

const PLACES = placeCounty as Record<string, string>
const CBSA_OF_COUNTY = new Map(METROS.flatMap((m) => m.counties.map((f) => [f, m.cbsa] as const)))
const PROGRAMS = programsByMetro(RELOCATE_PROGRAMS, (f) => CBSA_OF_COUNTY.get(f))

const lowerFirst = (x: string) => `${x.charAt(0).toLowerCase()}${x.slice(1)}`
const countyFipsOf = (city: string, st: string) => placeKeys(city).map((k) => PLACES[`${st}|${k}`]).find(Boolean) ?? null

/** The workforce board for a town, as a link to its page on our site. Null when the state's boards are not on file. */
export async function boardFor(city: string, st: string): Promise<LocalHelp | null> {
  const fips = countyFipsOf(city, st)
  const [boards, counties] = await Promise.all([getStateBoards(st), fips ? getStateCounties(st) : Promise.resolve([])])
  const county = fips ? (counties.find((c) => c.fips === fips)?.name ?? null) : null
  const b = pickBoard(boards, county, city)
  if (!b) return null
  return {
    name: b.knownAs || b.name,
    href: `/workforce-boards/${stateSlug(st)}/${b.slug}`,
    what: "the area's workforce board, with free job-search help at its American Job Centers, open to people moving in",
    external: false,
  }
}

/** The relocation program and workforce board for a town, the program first. Never throws: a failed read leaves the board out. */
export async function localHelpFor(city: string, st: string, cbsa: string | null): Promise<LocalHelp[]> {
  const program = cbsa ? PROGRAMS.get(cbsa) : undefined
  const board = await boardFor(city, st).catch(() => null)
  return [
    ...(program ? [{ name: program.program, href: `/rankings/cities-that-pay-you-to-move/${program.slug}`, what: lowerFirst(program.offer.replace(/^no cash:\s*/i, '')), external: false }] : []),
    ...(board ? [board] : []),
  ]
}

type HomeProfile = { currentCity: string | null; currentState: string | null; searchExpansion: unknown }
type AwayPosting = { id: string; title: string; companyName: string | null; location: string | null; targetRemotePolicy: string | null; disclosure?: string | null }

/**
 * Whether a job is in a place the member does not live in: a different metro area when both are known, else a different
 * state. Remote jobs and jobs with no readable town are never "away".
 */
export function isAwayFrom(home: { cbsa: string | null; st: string | null }, job: { cbsa: string | null; st: string }): boolean {
  if (home.cbsa && job.cbsa) return home.cbsa !== job.cbsa
  return !!home.st && home.st !== job.st
}

/** The help for applying to one job from out of town, or null when the job is local, remote or has no town. */
export async function fromAwayForJob(profile: HomeProfile, posting: AwayPosting, contacts: JobContacts | null | undefined): Promise<FromAwayHelp | null> {
  if ((posting.targetRemotePolicy ?? '').toLowerCase() === 'remote' || statesFromLocation(posting.location).isRemote) return null
  const place = feedPlace(posting.location)
  if (!place) return null
  const jobCbsa = metroPlace(posting.location)?.cbsa ?? null
  const catalog = await getAreaCatalog()
  const area = resolveArea({ city: profile.currentCity, state: profile.currentState }, catalog)
  const homeSt = stateCode(profile.currentState)
  if (!isAwayFrom({ cbsa: area.metro?.code ?? null, st: homeSt }, { cbsa: jobCbsa, st: place.state })) return null
  const home = area.metro || area.state ? costsFor({ metroCode: area.metro?.code, stateFips: area.state?.code }) : null
  const confidential = posting.disclosure === 'CONFIDENTIAL'
  const known = confidential ? undefined : contacts?.known[0]
  return {
    city: place.city,
    st: place.state,
    homeName: home ? homeLabel(home.name, !!area.metro) : null,
    moveBy: readSearchExpansion(profile.searchExpansion).moveBy ?? null,
    help: await localHelpFor(place.city, place.state, jobCbsa),
    contact: known ? { name: known.name, email: known.email, title: known.title } : null,
    job: { id: posting.id, title: posting.title, company: confidential ? null : posting.companyName },
  }
}
