import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { SubmitButton } from '@/components/ui/submit-button'
import { CompetitorBoardForm } from '@/components/admin/CompetitorBoardForm'
import { PLATFORM_LABEL, READABLE_SYSTEMS, type BoardPlatform, type JobSystem } from '@/lib/vision/competitor-boards-core'
import { formatDate } from '@/lib/vision/labels'
import { readBoardNowAction } from './actions'

export const maxDuration = 60

const SYSTEM_LABEL: Record<string, string> = {
  workday: 'Workday', greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', smartrecruiters: 'SmartRecruiters', ukg: 'UKG',
  oracle: 'Oracle', icims: 'iCIMS', csod: 'Cornerstone', careersite: 'Own career site', bamboohr: 'BambooHR', adp: 'ADP Workforce Now',
  peopleadmin: 'PeopleAdmin (its robots.txt bars us)', neogov: 'NEOGOV (read by our NEOGOV feed)', other: 'Other system (not read yet)',
  none: 'No link on the job',
}

const n = (x: number | null | undefined) => (x == null ? '—' : x.toLocaleString('en-US'))

export default async function CompetitorBoardsPage() {
  await requireAdmin()
  const boards = await prisma.competitorJobBoard.findMany({
    orderBy: [{ jobCount: { sort: 'desc', nulls: 'last' } }],
    select: {
      id: true, platform: true, organization: true, url: true, states: true, status: true, jobCount: true, employerCount: true,
      checkedAt: true, checkError: true, discoveredFrom: true, discoveredAt: true, ourJobCount: true, ourEmployerJobCount: true, ourCountedAt: true,
      competitor: { select: { name: true } },
      counts: { orderBy: { checkedAt: 'desc' }, take: 2, select: { jobCount: true } },
      employers: {
        where: { jobCount: { gt: 0 } },
        orderBy: { jobCount: 'desc' },
        select: { id: true, name: true, jobCount: true, system: true, applyUrl: true },
      },
    },
  })
  const totalJobs = boards.reduce((s, b) => s + (b.jobCount ?? 0), 0)
  const readable = new Set<string>(READABLE_SYSTEMS)

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6">
      <div>
        <p className="text-sm"><Link href="/support/admin/vision/competitors" className="underline">Competitors</Link></p>
        <h1 className="mt-1 text-2xl font-semibold">Competitors&apos; job boards</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Boards that Findem (Getro), Cavuno and JBoard run for chambers and economic development groups. Every Wednesday each board is
          read for its size, and each employer on it is traced to its own job system, which we then read for the jobs in the board&apos;s
          states. We never copy the competitor&apos;s listings. Every Sunday the websites of the economic development groups, workforce
          boards and chambers in our directories are searched for new boards (each site once a month); a board found is added here and
          read on the next Wednesday.
        </p>
      </div>

      <section className="rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Add a board</h2>
        <div className="mt-4"><CompetitorBoardForm /></div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">{boards.length} boards, {n(totalJobs)} jobs listed</h2>
        {boards.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No boards yet. Add one above; it is read as soon as it is added.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {boards.map((b) => {
              const [latest, previous] = b.counts
              const change = latest && previous ? latest.jobCount - previous.jobCount : null
              const traced = b.employers.filter((e) => e.system).length
              const read = b.employers.filter((e) => e.system && readable.has(e.system as JobSystem)).length
              return (
                <li key={b.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{b.organization}</p>
                      {b.discoveredFrom && (
                        <p className="text-xs text-muted-foreground">
                          Found by the monthly search{b.discoveredAt ? ` on ${formatDate(b.discoveredAt)}` : ''}, linked from{' '}
                          <a href={b.discoveredFrom} target="_blank" rel="noreferrer" className="underline">{b.discoveredFrom.replace('https://', '')}</a>
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {PLATFORM_LABEL[b.platform as BoardPlatform] ?? b.platform} · {b.states.join(', ') || 'no states'} ·{' '}
                        <a href={b.url} target="_blank" rel="noreferrer" className="underline">{b.url.replace('https://', '')}</a>
                      </p>
                    </div>
                    <form action={readBoardNowAction}>
                      <input type="hidden" name="boardId" value={b.id} />
                      <SubmitButton variant="outline" size="sm" pendingLabel="Reading…">Read now</SubmitButton>
                    </form>
                  </div>
                  {b.status === 'UNREADABLE' ? (
                    <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
                      Not read on {b.checkedAt ? formatDate(b.checkedAt) : 'its last try'}: {b.checkError}. It is tried again every week.
                    </p>
                  ) : (
                    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                      <div><dt className="text-muted-foreground">Jobs listed</dt><dd className="font-medium">{n(b.jobCount)}{change ? <span className="ml-1 text-xs text-muted-foreground">({change > 0 ? '+' : ''}{n(change)} since last read)</span> : null}</dd></div>
                      <div><dt className="text-muted-foreground">{b.platform === 'JBOARD' ? 'Employers found in a sample of its jobs' : 'Employers'}</dt><dd className="font-medium">{n(b.employerCount)}{b.platform === 'JBOARD' ? null : <> ({n(b.employers.length)} with jobs)</>}</dd></div>
                      <div><dt className="text-muted-foreground">Employers traced to their own system</dt><dd className="font-medium">{n(traced)} ({n(read)} we read)</dd></div>
                      <div><dt className="text-muted-foreground">Last read</dt><dd className="font-medium">{b.checkedAt ? formatDate(b.checkedAt) : 'Not yet'}</dd></div>
                    </dl>
                  )}
                  {b.ourJobCount != null && (
                    <p className="mt-3 text-sm">
                      <span className="font-medium">Next to ours:</span> NextChapter carries {n(b.ourJobCount)} open jobs in{' '}
                      {b.states.length ? b.states.join(', ') : 'the US'}{b.states.length ? ' (the whole state; their board covers its region)' : ''}
                      {b.ourEmployerJobCount ? <>, {n(b.ourEmployerJobCount)} of them from employers on their board</> : null}.
                      {b.jobCount != null && b.jobCount > b.ourJobCount && <span className="text-amber-700 dark:text-amber-300"> Their board lists more than we carry there.</span>}
                      {b.ourCountedAt && <span className="text-muted-foreground"> Counted {formatDate(b.ourCountedAt)}.</span>}
                    </p>
                  )}
                  {b.employers.length > 0 && (
                    <details className="mt-3">
                      <summary className="cursor-pointer text-sm font-medium">Employers on this board</summary>
                      <table className="mt-2 w-full text-sm">
                        <thead><tr className="text-left text-muted-foreground"><th className="py-1 font-normal">Employer</th><th className="py-1 font-normal">Jobs on the board</th><th className="py-1 font-normal">Their own job system</th></tr></thead>
                        <tbody>
                          {b.employers.map((e) => (
                            <tr key={e.id} className="border-t">
                              <td className="py-1 pr-3">{e.name}</td>
                              <td className="py-1 pr-3">{n(e.jobCount)}</td>
                              <td className="py-1">
                                {e.system ? (e.applyUrl ? <a href={e.applyUrl} target="_blank" rel="noreferrer" className="underline">{SYSTEM_LABEL[e.system] ?? e.system}</a> : SYSTEM_LABEL[e.system] ?? e.system) : <span className="text-muted-foreground">Not traced yet</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
