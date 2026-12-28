import { StatTile } from './StatTile'
import { EmptyState } from '@/components/ui/empty-state'
import { FileBarChart } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { valueReportSummary, type ValueReportSummary } from '@/lib/workforce/member-value-report-server'
import { VALUE_APPLICATIONS_MIN, VALUE_VIEWS_MIN, nextReportDate, valueCountsShown } from '@/lib/workforce/member-value-report'
import { MemberValueSection } from '@/emails/member-value-section'
import { MemberValueReportViewed } from '@/components/workforce/MemberValueReportViewed'

// Talent Hub › Member value report: the quarterly report each member employer got in its employer email (member-value-report.ts),
// who got it and the totals. The demo shows a sample for one fictional member.

const day = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const n = (v: number) => v.toLocaleString('en-US')

export async function MemberValueReport({ ctx }: { ctx: WorkspaceContext }) {
  const r = await valueReportSummary(ctx.institution.id)
  return <MemberValueReportView r={r} orgId={ctx.institution.id} orgName={ctx.institution.programBrandName ?? ctx.institution.name} next={day(nextReportDate())} />
}

/** The view alone (the dev preview draws it with a sample summary). */
export function MemberValueReportView({ r, orgId, orgName, next }: { r: ValueReportSummary; orgId: string; orgName: string; next: string }) {
  // Views and applications show at 25 views or 3 applications (portal-thresholds.ts), in the totals and in each member's row, the
  // same rule as the report each member got; the sample always shows them.
  const totalsShown = !!r.sample || valueCountsShown(r.totals)
  return (
    <div className="space-y-6">
      <MemberValueReportViewed orgId={orgId} quarter={r.quarter.key} members={r.rows.length} sample={!!r.sample} />
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">What membership brought your member employers, {r.quarter.label}</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Once a quarter each member employer gets a short report inside its employer email, brought to you by {orgName}: its jobs on the
          regional board, the views and applications they got, and how many relocators showed interest. Next one goes out {next}.
        </p>
      </div>

      {!r.eligible ? (
        <EmptyState icon={FileBarChart} title="Not included in your plan" description="Member value reports go to the member employers of paid chambers and economic development organizations." />
      ) : (
        <>
          <section aria-labelledby="value-totals" className="space-y-2">
            <h3 id="value-totals" className="text-base font-semibold">
              Totals{r.sample ? ' (sample)' : ''}
            </h3>
            <div className={totalsShown ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-5' : 'grid gap-3 sm:grid-cols-2'}>
              <StatTile label="Member employers reached" value={n(r.totals.members)} />
              <StatTile label="Their jobs listed and kept live" value={n(r.totals.jobs)} />
              {totalsShown && <StatTile label="Views of those jobs" value={n(r.totals.views)} />}
              {totalsShown && <StatTile label="Applications and Apply clicks" value={n(r.totals.applications)} />}
              {totalsShown && <StatTile label="Relocator interest" value={r.totals.relocatorsText} note="Summed across members; under 10 not shown" />}
            </div>
            {!totalsShown && (
              <p className="max-w-3xl text-xs text-muted-foreground">
                Views and applications show once they reach {VALUE_VIEWS_MIN} views or {VALUE_APPLICATIONS_MIN} applications. Until then each member&apos;s report leads with its jobs,
                the region&apos;s demand for its kind of work, the Dossier job seekers can share with it and its member badge.
              </p>
            )}
          </section>

          <section aria-labelledby="value-members" className="space-y-2">
            <h3 id="value-members" className="text-base font-semibold">
              Who got it
            </h3>
            {r.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No member employer has received a report for this quarter yet. The first goes out {next}, to each member with a contact who can receive email.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Member employer</th>
                      <th className="px-3 py-2 font-medium">Sent</th>
                      <th className="px-3 py-2 text-right font-medium">Jobs</th>
                      <th className="px-3 py-2 text-right font-medium">Views</th>
                      <th className="px-3 py-2 text-right font-medium">Applications</th>
                      <th className="px-3 py-2 text-right font-medium">Relocators</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {r.rows.map((row) => (
                      <tr key={row.memberCompanyId}>
                        <td className="px-3 py-2 font-medium">{row.companyName}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {day(row.sentAt)} · {row.via === 'digest' ? 'weekly employer email' : 'monthly note'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{n(row.jobs)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{valueCountsShown(row) ? n(row.views) : <span className="text-muted-foreground">—</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{valueCountsShown(row) ? n(row.applications) : <span className="text-muted-foreground">—</span>}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.relocators}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!r.sample && r.rows.some((row) => !valueCountsShown(row)) && (
              <p className="text-xs text-muted-foreground">
                — : under {VALUE_VIEWS_MIN} views and {VALUE_APPLICATIONS_MIN} applications, so that member&apos;s report led with its jobs, the region&apos;s demand, the Dossier and its badge instead.
              </p>
            )}
          </section>

          {r.sample && (
            <section aria-labelledby="value-sample" className="space-y-2">
              <h3 id="value-sample" className="text-base font-semibold">
                What a member sees (sample)
              </h3>
              <p className="text-sm text-muted-foreground">A fictional member and made-up figures; nothing here was sent.</p>
              <div className="max-w-xl rounded-lg border border-border bg-white p-6">
                <MemberValueSection s={r.sample} />
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
