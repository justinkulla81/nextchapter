// Employers › Introductions: every person the organization introduced to an employer, and where it stands. A view of the relocator
// cases already kept in Talent › Relocators (the intro is logged there as "Intro drafted to <employer>"); no new data and no new
// query: the same bounded read the Relocators page makes (150 newest cases). The case itself is worked in Relocators.

import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { listRelocators } from '@/lib/workforce/relocators'
import { readLog, relocatorStatusLabel } from '@/lib/workforce/relocators-core'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { StatTile } from './StatTile'

type Props = { ctx: WorkspaceContext; searchParams: object; base: string }

const INTRODUCED = ['INTRODUCED', 'INTERVIEWING', 'HIRED', 'MOVED']
const day = (d: Date | string | null) => (d ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(d)) : '—')

/** The employer named in the newest "Intro drafted to <employer>" log line, if any. */
function introOf(log: unknown): { employer: string; at: string } | null {
  const e = [...readLog(log)].reverse().find((l) => l.kind === 'NUDGED' && l.text.startsWith('Intro drafted to '))
  if (!e) return null
  const employer = e.text.replace(/^Intro drafted to /, '').replace(/ \((named|anonymous)\)$/, '').split(' for ')[0]
  return { employer, at: e.at }
}

export async function EmployerIntroductions({ ctx }: Props) {
  const rows = (await listRelocators(ctx.institution.id)).filter((r) => INTRODUCED.includes(r.status))
  const relocatorsHref = `${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/talent/relocators`
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Introduced" value={rows.length} />
        <StatTile label="Interviewing" value={rows.filter((r) => r.status === 'INTERVIEWING').length} />
        <StatTile label="Hired" value={rows.filter((r) => r.status === 'HIRED' || r.status === 'MOVED').length} />
        <StatTile label="Moved here" value={rows.filter((r) => r.status === 'MOVED').length} />
      </div>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
          No introductions yet. In{' '}
          <a href={relocatorsHref} className="font-medium text-primary hover:underline">
            Talent › Relocators
          </a>
          , match someone to open jobs and use “Introduce” to write the email to the employer; it shows here.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">People introduced to employers</caption>
            <thead className="bg-muted/50">
              <tr>
                {['Person', 'Employer', 'Introduced', 'Where it stands'].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const intro = introOf(r.log)
                return (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="px-3 py-2">
                      <a href={`${relocatorsHref}#relocator-${r.id}`} className="font-medium hover:underline">
                        {r.name}
                      </a>
                      {r.field && <span className="block text-xs text-muted-foreground">{r.field}</span>}
                    </td>
                    <td className="px-3 py-2">{intro?.employer ?? '—'}</td>
                    <td className="px-3 py-2">{day(intro?.at ?? null)}</td>
                    <td className="px-3 py-2">{relocatorStatusLabel(r.status)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
