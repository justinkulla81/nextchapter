import { countText, internCohortSummary, MIN_COHORT, type CohortIntern } from '@/lib/internships/cohort'

// The intern cohort view for an organization that runs an intern program (One Louisville's intern summit, a college, an employer
// group), with sample data: made-up interns at sample employers. Counts under 10 read "Fewer than 10"; names only with consent.
// ?small=1 shows a cohort under 10, where only that line is shown.

const EMPLOYERS = ['Sample Health Co.', 'Sample Distilling Group', 'Sample Appliances', 'Sample Utilities', 'Sample Logistics', 'Sample Bank']
const day = (iso: string) => new Date(`${iso}T00:00:00Z`)

function sample(n: number): CohortIntern[] {
  return Array.from({ length: n }, (_, i) => {
    const employer = EMPLOYERS[i < 18 ? 0 : i < 30 ? 1 : i < 40 ? 2 : 3 + (i % 3)]
    const finished = i % 7 !== 0
    const hired = finished && i % 3 !== 0
    return {
      name: `Sample Intern ${i + 1}`,
      consented: i % 4 === 0,
      employer,
      field: 'finance',
      endedAt: finished ? day('2026-08-14') : null,
      hire: hired ? { employer: i % 2 ? employer : 'Sample Bank', inRegion: true, startedAt: day('2026-09-15') } : null,
    }
  })
}

export default async function InternCohortPreview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const small = (await searchParams).small === '1'
  const s = internCohortSummary(sample(small ? 7 : 46), day('2026-12-21'))
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summer 2026 intern cohort · Louisville region</p>
        <h1 className="font-display text-3xl">{s.suppressed ? `Fewer than ${MIN_COHORT} interns so far` : `${countText(s.interns)} interns, ${s.conversionShare ?? '–'}% hired after their internship`}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">Counted from interns who joined NextChapter through your program. Any group under {MIN_COHORT} people shows as “Fewer than {MIN_COHORT}”, so no one can be picked out; a name shows only when that intern agreed to share it with you.</p>
        <button type="button" className="mt-2 h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground">Invite interns to join the cohort</button>
      </header>

      {!s.suppressed && (
        <>
          <section className="grid gap-3 sm:grid-cols-4" aria-label="Cohort totals">
            {[
              ['Interns', countText(s.interns), 'joined through your program'],
              ['Finished', countText(s.finished), 'internship has ended'],
              ['Hired where they interned', countText(s.hiredSameEmployer), 'within 6 months of the end'],
              ['Hired elsewhere in the region', countText(s.hiredInRegion), 'stayed in the region'],
            ].map(([label, n, why]) => (
              <div key={label} className="rounded-lg bg-tint-sky/60 p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="font-display text-2xl">{n}</p>
                <p className="text-xs text-muted-foreground">{why}</p>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold">By employer</h2>
            <ul className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
              {s.byEmployer.map((e) => <li key={e.employer} className="flex justify-between p-3"><span>{e.employer}</span><span>{e.interns} interns</span></li>)}
              <li className="flex justify-between p-3 text-muted-foreground"><span>Other employers</span><span>{countText(s.otherEmployers)}</span></li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Interns who share their name with you ({s.named.length})</h2>
            <ul className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
              {s.named.map((n) => <li key={n.name} className="flex justify-between p-3"><span>{n.name} · {n.employer}</span><span className="text-muted-foreground">{n.hiredBy ? `Hired by ${n.hiredBy}` : 'Looking'}</span></li>)}
            </ul>
          </section>
        </>
      )}
    </main>
  )
}
