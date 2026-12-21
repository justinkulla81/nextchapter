import { H2, LINK } from '@/components/seo/SeoPage'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import Link from 'next/link'
import { remoteWorkerPrograms, placeListPath } from '@/lib/rankings/place-lists'
import { remoteProgramsFor } from '@/lib/relocate/near'
import { STATUS_LABEL, type RelocateProgram } from '@/lib/relocate/programs'
import { placePath } from '@/lib/relocate/score'
import { getRelocateSnapshot } from '@/lib/relocate/store'

const REMOTE_LIST = 'places-recruiting-remote-workers-to-move-there'
const IN_STATE_SHOWN = 5

const terms = (p: RelocateProgram) =>
  [p.cash ? `$${p.cash.toLocaleString('en-US')} cash` : p.value ? 'perks, no cash' : 'relocation help, no cash', p.value && p.value !== p.cash ? `package worth $${p.value.toLocaleString('en-US')}` : null].filter(Boolean).join(', ')

/** A city or county page's remote-worker relocation programs: the ones covering the place's area first, else the ones elsewhere
 *  in its state. A state page (`statewide`) lists every one in the state. The relocation snapshot is one BoardFigure row held an hour per instance (src/lib/relocate/store.ts). */
export async function RemoteWorkerPrograms({ state, stateLabel, fips, scope, surface, statewide = false }: { state: string; stateLabel: string; fips: string | null; scope: string; surface: string; statewide?: boolean }) {
  const snap = await getRelocateSnapshot().catch(() => null)
  const { here, inState } = remoteProgramsFor({ state, fips }, remoteWorkerPrograms(), snap?.areas ?? [])
  if (!here.length && !inState.length) return null
  const item = (p: RelocateProgram, near: boolean) => (
    <li key={p.slug}>
      <TrackedLink href={placePath(p.slug)} prefetch={false} className={LINK} event="place_remote_program_opened" properties={{ surface, state, program: p.slug, near }}>{p.program}</TrackedLink>
      <span className="text-muted-foreground"> ({p.place.includes(`, ${p.st}`) ? p.place : `${p.place}, ${p.st}`})</span>: {terms(p)}
      {p.status !== 'open' && p.status !== 'active' ? <span className="text-xs text-muted-foreground"> · {STATUS_LABEL[p.status].toLowerCase()}</span> : null}
    </li>
  )
  return (
    <section aria-labelledby="remote-programs" className="mt-12">
      <h2 id="remote-programs" className={H2}>{here.length ? `Remote-worker programs in the ${scope} area` : `Remote-worker programs in ${stateLabel}`}</h2>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        {statewide
          ? `${inState.length === 1 ? 'One place' : `${inState.length} places`} in ${stateLabel} pay or help people who keep a remote job to move there, most cash first.`
          : here.length
          ? `Places in the ${scope} area that pay or help people who keep a remote job to move there; each program covers the place named.`
          : `No program covers ${scope} itself; these ${stateLabel} places pay or help people who keep a remote job to move there.`}{' '}
        From our <Link prefetch={false} href={placeListPath(REMOTE_LIST)} className={LINK}>places recruiting remote workers</Link> list; check each program&rsquo;s terms before you apply.
      </p>
      <ul className="mt-4 space-y-2 text-sm">
        {here.map((p) => item(p, true))}
        {!here.length && inState.slice(0, statewide ? inState.length : IN_STATE_SHOWN).map((p) => item(p, false))}
      </ul>
      {here.length > 0 && inState.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{inState.length} more in {stateLabel} on the <Link prefetch={false} href={`${placeListPath(REMOTE_LIST)}#states`} className={LINK}>full list</Link>.</p>}
      {!statewide && !here.length && inState.length > IN_STATE_SHOWN && <p className="mt-3 text-sm text-muted-foreground"><Link prefetch={false} href={`${placeListPath(REMOTE_LIST)}#states`} className={LINK}>All {inState.length} in {stateLabel}</Link></p>}
    </section>
  )
}
