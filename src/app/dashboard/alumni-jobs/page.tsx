import type { Metadata } from 'next'
import { getDashboardProfile } from '@/lib/dashboard/get-dashboard-data'
import { listAlumniJobs } from '@/lib/jobs/alumni-jobs'

import { PageHeader } from '@/components/candidate/PageHeader'
import { ActionLink } from '@/components/candidate/ActionLink'

export const metadata: Metadata = { title: 'Alumni jobs' }

export default async function AlumniJobsPage() {
  const profile = await getDashboardProfile()
  const jobs = await listAlumniJobs(profile.id)

  return (
    <div className="space-y-8">
      <PageHeader
        title="Alumni jobs"
        intro="Roles chosen for you by your groups, and roles employers posted just for your school’s alumni. Featured roles come first."
        action={
          jobs.length === 0 ? (
            <ActionLink href="/dashboard/find-my-job" kind="primary" event="alumni_jobs_find_job_clicked" props={{ source: 'alumni_jobs_empty' }}>
              Find a job
            </ActionLink>
          ) : undefined
        }
      />
      {jobs.length === 0 ? (
        <section className="space-y-2 rounded-2xl border border-border p-7">
          <h2 className="font-display text-xl font-semibold text-ink">Nothing posted for your school yet</h2>
          <p className="max-w-2xl text-base text-muted-foreground">When an employer posts a role for your school’s alumni, it shows up here with the reason it is for you.</p>
        </section>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {jobs.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-base font-semibold text-ink">{j.title}</p>
                {j.featuredBy && (
                  <p className="text-sm text-ink">
                    Featured by {j.featuredBy}
                    {j.featuredNote ? `: “${j.featuredNote}”` : ''}
                  </p>
                )}
                {j.institutionScopeId && <p className="text-sm text-ink">Posted for {j.institutionName ? `${j.institutionName} alumni` : 'alumni of your school'}, so you are in a smaller group of applicants.</p>}
                <p className="text-sm text-muted-foreground">{[j.companyName, j.location].filter(Boolean).join(' · ')}</p>
                {j.relocation && <p className="text-sm text-ink">{j.relocation}</p>}
              </div>
              <ActionLink href={j.url} external event="alumni_job_opened" props={{ jobId: j.id, institution: j.institutionName, featured: !!j.featuredAt, relocation: j.relocation ?? null }}>
                See the role
              </ActionLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
