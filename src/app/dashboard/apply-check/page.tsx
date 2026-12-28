import type { Metadata } from 'next'
import Link from 'next/link'
import { getDashboardProfile } from '@/lib/dashboard/get-dashboard-data'
import { prisma } from '@/lib/prisma'
import { PageHeader } from '@/components/candidate/PageHeader'
import { ApplyCheck } from '@/components/dashboard/one-board/ApplyCheck'
import { offersFor } from '@/lib/get-noticed/server'

export const metadata: Metadata = { title: 'Did you apply?', robots: { index: false, follow: false } }

// The weekly email's "Did you apply to <job> at <company>?" line opens here (Get noticed, src/lib/get-noticed/). The answer is
// saved on the button press, never on opening the link, so a mail scanner that follows it changes nothing. One headline, one
// primary action (the answer the person picked in the email). Adds a page; removes nothing from Home.
export default async function ApplyCheckPage({ searchParams }: { searchParams: Promise<{ job?: string; a?: string }> }) {
  const profile = await getDashboardProfile()
  const { job, a } = await searchParams
  const t = job
    ? await prisma.trackedJob.findFirst({ where: { id: job, candidateId: profile.id }, select: { id: true, title: true, companyName: true, promptAnswer: true, jobPostingId: true } })
    : null
  if (!t) {
    return (
      <div className="space-y-4">
        <PageHeader title="We couldn’t find that job" intro="It may have been removed from My jobs." />
        <Link href="/dashboard/find-my-job?tab=my_jobs" className="text-sm font-medium text-primary underline underline-offset-4">
          Open My jobs
        </Link>
      </div>
    )
  }
  const already = t.promptAnswer === 'applied' || !!t.jobPostingId
  const offers = already ? await offersFor(profile.id, [t.id]) : []
  return (
    <div className="space-y-6">
      <PageHeader title={`Did you apply to ${t.title}${t.companyName ? ` at ${t.companyName}` : ''}?`} intro="Telling us keeps My jobs right, and lets us help the employer notice you." />
      <ApplyCheck trackedJobId={t.id} picked={a === 'not_yet' ? 'not_yet' : 'applied'} already={already} offers={offers} />
    </div>
  )
}
