// The state grant section of Reports (src/lib/workforce/grant-program.ts builds it): the two goals, the application lines, qualified
// leads by source, the other totals, every count by county with the grant counties' subtotal, and the top markets and job titles.
// Every count has already passed the privacy rule in the builder, so the screen and the CSV carry the same words.

import { cn } from '@/lib/utils'
import { METRICS, type CountyTable, type Goal, type GrantProgramReport, type ProgramLine } from '@/lib/workforce/grant-program'

export function GoalBar({ g }: { g: Goal }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <p className="text-sm font-medium text-muted-foreground">{g.label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">
        {g.count.text} <span className="text-base font-normal text-muted-foreground">of {g.target.toLocaleString('en-US')}</span>
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={g.share === null ? 'Progress not shown: fewer than 10' : `${Math.round(g.share * 100)}% of the goal`}>
        <div className="h-full rounded-full bg-foreground/70" style={{ width: `${Math.round((g.share ?? 0) * 100)}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{g.note}</p>
    </div>
  )
}

function Lines({ id, title, lines, note }: { id: string; title: string; lines: ProgramLine[]; note?: string }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">{title}</h3>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {lines.map((l) => (
          <li key={l.key} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
            <span>
              <span className="font-medium">{l.label}</span>
              <span className="block text-xs text-muted-foreground">{l.note}</span>
            </span>
            <span className={cn('tabular-nums', l.cell.value === null ? 'text-muted-foreground' : 'font-semibold')}>{l.cell.text}</span>
          </li>
        ))}
      </ul>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </section>
  )
}

export function CountyTableView({ id, t, metrics = METRICS.map((m) => m.key) }: { id: string; t: CountyTable; metrics?: (typeof METRICS)[number]['key'][] }) {
  const cols = METRICS.filter((m) => metrics.includes(m.key))
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">By county</h3>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">County</th>
              {cols.map((m) => <th key={m.key} scope="col" className="px-3 py-2 text-right font-medium">{m.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r) => (
              <tr key={r.key} className={cn('border-t border-border', (r.kind === 'grant_subtotal' || r.kind === 'total') && 'bg-muted/40 font-semibold')}>
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {r.name}
                  {r.kind === 'grant' && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-normal">Grant county</span>}
                </th>
                {cols.map((m) => <td key={m.key} className={cn('px-3 py-2 text-right tabular-nums', r.cells[m.key].value === null && 'text-muted-foreground')}>{r.cells[m.key].text}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t.note}</p>
    </section>
  )
}

function TopList({ id, title, items, empty }: { id: string; title: string; items: { name: string; cell: { text: string } }[]; empty: string }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h3 id={id} className="text-base font-semibold">{title}</h3>
      {items.length ? (
        <ol className="divide-y divide-border rounded-lg border border-border">
          {items.map((x, i) => (
            <li key={x.name} className="flex items-baseline justify-between gap-2 px-4 py-2 text-sm">
              <span><span className="mr-2 text-muted-foreground tabular-nums">{i + 1}.</span>{x.name}</span>
              <span className="font-semibold tabular-nums">{x.cell.text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  )
}

/** The whole grant section (State grant report). `importForm`: the staff-only lead import, when the viewer may use it. */
export function GrantProgramView({ p, importForm = null }: { p: GrantProgramReport; importForm?: React.ReactNode }) {
  return (
    <div className="space-y-6">
      {p.sample && (
        <p className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
          Sample figures: this demo shows made-up counts so you can see what the {p.name} report will hold.
        </p>
      )}
      <section aria-label="Goals" className="grid gap-3 sm:grid-cols-2">
        <GoalBar g={p.goals.applications} />
        <GoalBar g={p.goals.leads} />
      </section>
      <Lines id="grant-applications" title="Applications" lines={p.applications} />
      <section aria-labelledby="grant-leads" className="space-y-2">
        <h3 id="grant-leads" className="text-base font-semibold">Qualified leads: {p.leads.total.text}</h3>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {p.leads.bySource.map((s) => (
            <li key={s.key} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5 text-sm">
              <span><span className="font-medium">{s.label}</span><span className="block text-xs text-muted-foreground">{s.note}</span></span>
              <span className={cn('tabular-nums', s.cell.value === null ? 'text-muted-foreground' : 'font-semibold')}>{s.cell.text}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{p.leads.definition}</p>
      </section>
      <Lines id="grant-program-totals" title="Clicks, form fills and hires" lines={p.lines} />
      <CountyTableView id="grant-counties" t={p.counties} />
      <div className="grid gap-6 md:grid-cols-2">
        <TopList id="grant-top-markets" title="Top 10 markets people came from" items={p.topMarkets} empty="No market has 10 or more people yet." />
        <TopList id="grant-top-titles" title="Top 10 job titles clicked" items={p.topTitles} empty="No job title has 10 or more clicks yet." />
      </div>
      <p className="text-xs text-muted-foreground">Markets and titles with fewer than 10 are not listed. A market is the metro of the city a person gave, or their state.</p>
      {importForm}
    </div>
  )
}
