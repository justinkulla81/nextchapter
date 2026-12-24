import Link from 'next/link'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { SubmitButton } from '@/components/ui/submit-button'
import { RESEARCH_ADDRESS, RESEARCH_SUBJECTS, RESEARCH_TOPIC_PREFIX, SUBJECT_LABEL, noteLink, researchTopic, subjectOf } from '@/lib/research-notes/research-text'
import { markResearchItemStatus, setResearchNoteForReport } from '@/app/support/admin/(portal)/digest/actions'

// The research@ library on the Market Pulse page: search everything the owner asked us to remember. One read of at most 30
// narrow rows; the search runs in the database over the title, summary, facts and stored source text.

const SHOWN = 30

function href(q: string, subject: string) {
  const params = new URLSearchParams({ ...(q ? { rq: q } : {}), ...(subject ? { rs: subject } : {}) }).toString()
  return `/support/admin/digest${params ? `?${params}` : ''}#research-notes`
}

export async function ResearchNotesPanel({ q, subject }: { q: string; subject: string }) {
  const term = q.trim().slice(0, 200)
  const active = RESEARCH_SUBJECTS.find((s) => s === subject) ?? null
  const contains = { contains: term, mode: 'insensitive' as const }
  const where: Prisma.ResearchLibraryItemWhereInput = {
    discoveryTopic: active ? researchTopic(active) : { startsWith: RESEARCH_TOPIC_PREFIX },
    status: { not: 'dismissed' },
    ...(term ? { OR: [{ title: contains }, { summary: contains }, { newsSource: contains }, { fetchedContent: contains }] } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.researchLibraryItem.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: SHOWN,
      select: { id: true, title: true, summary: true, url: true, suggestedAction: true, discoveryTopic: true, createdAt: true, newsSource: true, newsArticleDate: true, forReport: true, reportUsedAt: true, needsReview: true },
    }),
    prisma.researchLibraryItem.count({ where }),
  ])

  return (
    <section id="research-notes" className="space-y-4 rounded-lg border border-border p-4">
      <div>
        <h2 className="text-lg font-semibold">Research library from research@</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Email {RESEARCH_ADDRESS} a link, PDF, screenshot or note about jobs, the market or AI. It is summarized and kept here within
          five minutes. Nothing here goes to users. You get a summary of the month&apos;s items on the 1st; only current academic work worth citing is marked for the employment report.
        </p>
      </div>

      <form action="/support/admin/digest#research-notes" method="get" className="flex flex-wrap gap-2">
        {active && <input type="hidden" name="rs" value={active} />}
        <input
          type="search"
          name="rq"
          defaultValue={term}
          aria-label="Search the research library"
          placeholder="Search titles, findings and source text"
          className="min-w-64 flex-1 rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-brand"
        />
        <SubmitButton pendingLabel="Searching…">Search library</SubmitButton>
      </form>

      <nav aria-label="Filter by subject" className="flex flex-wrap gap-2">
        {([null, ...RESEARCH_SUBJECTS] as const).map((s) => (
          <Link
            key={s ?? 'all'}
            href={href(term, s ?? '')}
            aria-current={active === s ? 'true' : undefined}
            className={`rounded-md border px-3 py-1.5 text-sm ${active === s ? 'border-foreground bg-muted font-medium' : 'border-border hover:bg-muted'}`}
          >
            {s ? SUBJECT_LABEL[s] : 'All'}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {term || active ? 'Nothing in the library matches. Try another word or choose All.' : `Nothing saved yet. Send something to ${RESEARCH_ADDRESS} to start the library.`}
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{total > rows.length ? `Newest ${rows.length} of ${total}. Search to narrow.` : `${total} saved`}</p>
          <ul className="space-y-2">
            {rows.map((row) => {
              const link = noteLink(row.url)
              const topic = subjectOf(row.discoveryTopic)
              const meta = [
                row.newsSource,
                row.newsArticleDate && `published ${row.newsArticleDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}`,
                topic && SUBJECT_LABEL[topic],
                `saved ${row.createdAt.toLocaleDateString()}`,
              ].filter(Boolean)
              return (
                <li key={row.id} className="rounded-md bg-muted/50 p-3">
                  <p className="text-sm font-medium">
                    {link ? (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{row.title || link}</a>
                    ) : (
                      row.title
                    )}
                    {row.needsReview && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Needs review</span>}
                    {row.forReport && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900">{row.reportUsedAt ? 'Used in the report' : 'For the report'}</span>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{meta.join(' · ')}</p>
                  {row.summary && <p className="mt-1 whitespace-pre-line text-sm">{row.summary}</p>}
                  {row.suggestedAction && <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{row.suggestedAction.replace(/^Sent to research@\.\s*/, '')}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!row.reportUsedAt && (
                      <form action={setResearchNoteForReport.bind(null, row.id, !row.forReport)}>
                        <SubmitButton size="sm" variant="outline" pendingLabel="Saving…" savedLabel="Saved">
                          {row.forReport ? 'Take off the report list' : 'Add to the report list'}
                        </SubmitButton>
                      </form>
                    )}
                    <form action={markResearchItemStatus.bind(null, row.id, 'dismissed')}>
                      <SubmitButton size="sm" variant="outline" pendingLabel="Hiding…" savedLabel="Hidden">Hide from library</SubmitButton>
                    </form>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
