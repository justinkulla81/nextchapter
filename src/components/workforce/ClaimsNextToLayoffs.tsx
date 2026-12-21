import { stateName } from '@/lib/seo/states'
import { CLAIMS_SOURCE, CLAIMS_SOURCE_URL, claimsChangeText } from '@/lib/workforce/ui-claims'
import { claimsForStates } from '@/lib/workforce/ui-claims-data'
import { marketStates, orgMarkets } from '@/lib/workforce/org-markets'

// Unemployment insurance initial claims next to layoff figures: for each state of the organization's region and the markets it
// tracks, the last four weeks against the same weeks a year ago (DOL ETA 539). A server component: drop it in wherever a region's
// layoff figures appear. Pass `states` to show given states, or `inst` to use the organization's region and tracked markets.

const fmtDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export async function ClaimsNextToLayoffs({ states, inst }: { states?: string[]; inst?: { profile: unknown; enabledFeatures: unknown; orgType?: string | null } }) {
  const list = states ?? (inst ? marketStates(await orgMarkets(inst).catch(() => ({ region: null, tracked: [] }))) : [])
  if (!list.length) return null
  const rows = await claimsForStates(list).catch(() => [])
  return (
    <section aria-labelledby="ui-claims" className="space-y-2">
      <h2 id="ui-claims" className="text-base font-semibold">
        Unemployment claims, last 4 weeks
      </h2>
      <p className="text-sm text-muted-foreground">New unemployment insurance claims filed in each state, against the same weeks a year ago. A rise often shows layoffs before notices are filed.</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">The claims figures load on Mondays. Check back after the next update.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {rows.map((r) => (
            <li key={r.state} className="flex flex-wrap justify-between gap-2 p-3">
              <span className="font-medium">{stateName(r.state) ?? r.state}</span>
              <span className="text-muted-foreground">
                {r.last4.toLocaleString()} claims in the 4 weeks to {fmtDay(r.weekEnding)} ·{' '}
                <span className={r.change != null && r.change >= 0.02 ? 'font-medium text-foreground' : undefined}>{claimsChangeText(r.change)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Source:{' '}
        <a href={CLAIMS_SOURCE_URL} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {CLAIMS_SOURCE}
        </a>
        . Statewide, not metro.
      </p>
    </section>
  )
}
