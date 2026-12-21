// "AI and your workforce": the share of the region's white-collar jobs in high, some and little AI-exposure occupations (a tall
// segmented bar), its largest occupations with their exposure and open jobs, open jobs asking for AI skills and their posted pay.
// Shown in the Market tracker report and in Talent Hub › Market. Built by buildAiWorkforce (src/lib/workforce/ai-retraining.ts).
// Colors: one blue ramp, ordinal (dark = more exposed), validated with the dataviz validator (--ordinal, light surface).

import { BAND_LABEL, scorePercent, type ExposureBand } from '@/lib/skills/ai-exposure'
import { SOC_GROUP_LABEL, type AiWorkforce } from '@/lib/workforce/ai-retraining'

const BANDS: ExposureBand[] = ['high', 'some', 'little']
const FILL: Record<ExposureBand, string> = { high: '#0f4a96', some: '#2370cd', little: '#84b9f3' }
const INK: Record<ExposureBand, string> = { high: '#ffffff', some: '#ffffff', little: '#0b1f3a' }
const n0 = (n: number) => Math.round(n).toLocaleString('en-US')
const pct = (x: number) => `${Math.round(x * 100)}%`
const usd = (n: number | null) => (n == null ? '—' : `$${Math.round(n / 1000)}k`)

export function AiWorkforceSection({ data, heading = 'h2', headline = true }: { data: AiWorkforce; heading?: 'h2' | 'h3'; headline?: boolean }) {
  const H = heading
  const e = data.employment
  const o = data.openings
  return (
    <section aria-labelledby="ai-workforce" className="space-y-5">
      <div className="space-y-1">
        <H id="ai-workforce" className="text-base font-semibold">AI and your workforce</H>
        <p className="max-w-3xl text-sm text-muted-foreground">
          AI is reshaping white-collar work. These figures show how much of {data.regionName}’s white-collar work it already touches, and what local employers ask for.
        </p>
      </div>

      {data.headline && (headline ? (
        <div className="space-y-1">
          <p className="text-5xl font-semibold text-ink">{data.headline.value}</p>
          <p className="text-sm font-medium">{data.headline.label}</p>
          <p className="max-w-3xl text-sm text-muted-foreground">{data.headline.why}</p>
        </div>
      ) : (
        // Inside a report that already has its own hero number: the same figure as a sentence (one hero per view).
        <p className="max-w-3xl text-sm"><span className="font-semibold">{data.headline.value}</span> {data.headline.label}. <span className="text-muted-foreground">{data.headline.why}</span></p>
      ))}

      {e && e.measured > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">White-collar jobs by AI exposure of the occupation</p>
          <div role="img" aria-label={`White-collar jobs in ${data.regionName}: ${BANDS.map((b) => `${BAND_LABEL[b]} ${pct(e.bands[b].share)} (${n0(e.bands[b].jobs)} jobs)`).join(', ')}`} className="flex h-7 w-full gap-0.5">
            {BANDS.filter((b) => e.bands[b].jobs > 0).map((b) => (
              <div
                key={b}
                tabIndex={0}
                title={`${BAND_LABEL[b]}: ${n0(e.bands[b].jobs)} jobs, ${pct(e.bands[b].share)}`}
                className="flex items-center rounded px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{ width: `${e.bands[b].share * 100}%`, background: FILL[b], color: INK[b] }}
              >
                {e.bands[b].share >= 0.07 ? pct(e.bands[b].share) : ''}
              </div>
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
            {BANDS.map((b) => (
              <li key={b} className="flex items-center gap-1.5">
                <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: FILL[b] }} />
                {BAND_LABEL[b]} AI exposure{e.bands[b].share < 0.07 ? ` (${pct(e.bands[b].share)})` : ''}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {n0(e.measured)} white-collar jobs in {e.groupsCovered.length} occupation groups ({e.groupsCovered.map((g) => SOC_GROUP_LABEL[g]).join(', ')}).
            {e.groupsMissing.length > 0 && <> Not yet in our metro figures: {e.groupsMissing.map((g) => SOC_GROUP_LABEL[g]).join(', ')} occupations.</>}
            {e.unmeasured > 0 && <> {n0(e.unmeasured)} jobs are in occupations without an exposure score and are left out of the shares.</>}
          </p>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">BLS occupation figures for your metro are not loaded yet, so the employment split is not shown.</p>
      )}

      {data.top.length > 0 && (
        <div className="space-y-2">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">The region’s largest white-collar occupations, their AI exposure and open jobs</caption>
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Occupation</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Jobs here</th>
                  <th scope="col" className="px-3 py-2 font-medium">AI exposure</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Open now</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Median pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.top.map((t) => (
                  <tr key={t.soc6}>
                    <td className="px-3 py-2 first-letter:uppercase">{t.title}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n0(t.employment)}</td>
                    <td className="px-3 py-2">{t.band ? `${BAND_LABEL[t.band]} (${scorePercent(t.score!)})` : 'Not measured'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n0(t.open)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{usd(t.median)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {o && (
        <div className="space-y-1 text-sm">
          <p>
            <span className="font-medium">{o.read ? pct(o.askAi / o.read) : '—'}</span> of open white-collar jobs in {data.regionName} ask for a specific AI skill ({n0(o.askAi)} of the {n0(o.read)} whose full posting we read; {n0(o.whiteCollar)} open in all).
          </p>
          {data.pay ? (
            <p>
              Posted pay on jobs that ask for an AI skill: a median of <span className="font-medium">{usd(data.pay.medAi)}</span> against {usd(data.pay.medBase)} for jobs that do not mention AI ({data.pay.gapPct >= 0 ? '+' : ''}{pct(data.pay.gapPct)}; {n0(data.pay.nAi)} and {n0(data.pay.nBase)} paid postings).
            </p>
          ) : (
            <p className="text-muted-foreground">Too few local postings list pay on both sides to compare AI-skill pay with the rest (30 a side are needed).</p>
          )}
          <p className="text-xs text-muted-foreground">
            All occupations (secondary frame, not white-collar only): {n0(o.allOccupations.open)} open jobs; {o.allOccupations.read ? pct(o.allOccupations.askAi / o.allOccupations.read) : '—'} of those read in full ask for an AI skill.
          </p>
        </div>
      )}

      <ul className="space-y-0.5 text-xs text-muted-foreground">
        {data.sources.map((s) => (
          <li key={s.label}><span className="font-medium">{s.label}:</span> {s.text}</li>
        ))}
      </ul>
    </section>
  )
}
