import type { Metadata } from 'next'
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'
import { Section, TopicShell } from '@/components/topics/blocks'
import { EmptyState } from '@/components/ui/empty-state'
import { InternshipActions } from '@/components/internships/InternshipActions'
import { canonical } from '@/lib/seo/canonical'
import { SITE_URL } from '@/lib/seo/facts'
import { pageH1, pageSeoMeta } from '@/lib/seo/keywords'
import { US_STATES } from '@/lib/constants/us-states'
import { payBasisLabel } from '@/lib/jobs/work-type'
import { INTERNSHIP_FIELDS, INTERNSHIP_FIELD_LABEL, INTERNSHIP_FIELD_MAJORS, INTERNSHIP_TERMS, INTERNSHIP_TERM_LABEL, type InternshipField, type InternshipTerm } from '@/lib/internships/fields'
import { parseStudentBoardFilters, studentBoardHasFilters, studentInternshipBoard } from '@/lib/internships/board'
import { internshipDeadlineText, type StudentInternship } from '@/lib/internships/board-rows'

// The student internship board (docs/internship-journey.md): professional, degree-track internships and co-ops at US
// employers, soonest deadline first. Not prerendered (it reads the database); the CDN holds each filter set 6 hours
// (next.config.ts). The bare page is indexed; filtered views are not (they are thin copies of it). The page's one
// registration ask is TopicShell's NextStepBox.
export const dynamic = 'force-dynamic'

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const filtered = studentBoardHasFilters(parseStudentBoardFilters(await searchParams))
  return { ...pageSeoMeta('/jobs/internships'), ...canonical('/jobs/internships'), robots: { index: !filtered, follow: true } }
}

// Aggregator partner terms ask us to name them next to their listings.
const ATTRIBUTED_SOURCES = new Set(['Jooble', 'Careerjet'])
const selectClass = 'h-9 rounded-md border border-input bg-background px-2 text-sm'

function facts(r: StudentInternship): string[] {
  const term = r.term ? `${INTERNSHIP_TERM_LABEL[r.term as InternshipTerm] ?? r.term}${r.termYear ? ` ${r.termYear}` : ''}` : null
  const pay = payBasisLabel({ title: r.title, salaryMin: r.salaryMin, salaryMax: r.salaryMax, payPeriod: r.payPeriod, workType: 'internship' })
  return [
    internshipDeadlineText(r.deadline) ?? 'No deadline stated: apply early',
    term,
    pay ?? 'Pay not stated',
    r.sourceName && ATTRIBUTED_SOURCES.has(r.sourceName) ? `via ${r.sourceName}` : null,
  ].filter((x): x is string => !!x)
}

export default async function InternshipsBoardPage({ searchParams }: { searchParams: SearchParams }) {
  const filters = parseStudentBoardFilters(await searchParams)
  const filtered = studentBoardHasFilters(filters)
  let rows: StudentInternship[] = []
  let problem: string | null = null
  try {
    rows = await studentInternshipBoard(filters)
  } catch (error) {
    console.error('internship board failed:', error instanceof Error ? error.message : error)
    problem = 'The internship list is unavailable right now. Try again in a minute.'
  }

  return (
    <TopicShell
      trail={[{ name: 'Jobs', path: '/jobs' }, { name: 'Internships', path: '/jobs/internships' }]}
      title={pageH1('/jobs/internships', 'Internships for students and new grads, soonest deadline first')}
      intro="Paid, professional internships and co-ops at US employers, read from their own career sites: business, finance, engineering, software, data, marketing, healthcare, policy and more. Each one says when to apply by, the term and the pay when the employer states them. Hourly, frontline and unpaid “internships” are left out."
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Internships for students and new grads', url: `${SITE_URL}/jobs/internships` }]}
    >
      <Section id="list" title={filtered ? 'Internships that match' : 'Open internships'}>
        <form method="get" className="mb-4 flex flex-wrap items-end gap-3" aria-label="Filter internships">
          <label className="space-y-1.5 text-sm">
            <span className="block font-medium">Field or major</span>
            <select name="field" defaultValue={filters.field ?? ''} className={selectClass}>
              <option value="">Any field</option>
              {INTERNSHIP_FIELDS.map((f) => <option key={f} value={f}>{INTERNSHIP_FIELD_LABEL[f]}</option>)}
            </select>
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="block font-medium">Term</span>
            <select name="term" defaultValue={filters.term ?? ''} className={selectClass}>
              <option value="">Any term</option>
              {INTERNSHIP_TERMS.map((t) => <option key={t} value={t}>{INTERNSHIP_TERM_LABEL[t]}</option>)}
            </select>
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="block font-medium">State</span>
            <select name="state" defaultValue={filters.state ?? ''} className={selectClass}>
              <option value="">Anywhere in the US</option>
              {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </label>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" name="paid" value="1" defaultChecked={!!filters.paid} className="size-4" />
            Pay stated
          </label>
          <button type="submit" className="inline-flex h-9 items-center rounded-md border border-border bg-background px-4 text-sm font-medium hover:bg-muted">
            Show internships
          </button>
          {filtered && <Link prefetch={false} href="/jobs/internships" className="text-sm text-muted-foreground underline">Clear</Link>}
        </form>
        {filters.field && <p className="mb-3 text-xs text-muted-foreground">Suits: {INTERNSHIP_FIELD_MAJORS[filters.field as InternshipField]}.</p>}

        {problem ? (
          <p role="alert" className="rounded-lg border border-border bg-card p-4 text-sm">{problem}</p>
        ) : rows.length ? (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {rows.map((r) => (
              <li key={`${r.source}-${r.id}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-medium">{r.title}</p>
                  <p className="text-sm text-muted-foreground">{[r.companyName, r.remote ? (r.location ? `${r.location} · Remote` : 'Remote') : r.location].filter(Boolean).join(' · ')}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{facts(r).join(' · ')}</p>
                </div>
                <InternshipActions jobId={r.id} href={r.url} source={r.source} title={r.title} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={GraduationCap}
            title={filtered ? 'No internships match these filters' : 'No internships listed right now'}
            description={filtered ? 'Try another field, term or state, or clear the filters.' : 'New internships arrive every week. Check back soon.'}
          />
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Looking for a full-time first job instead? <Link prefetch={false} href="/jobs/entry-level" className="underline underline-offset-4">Entry-level jobs by role</Link>.
        </p>
      </Section>
    </TopicShell>
  )
}
