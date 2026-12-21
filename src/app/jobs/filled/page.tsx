import type { Metadata } from 'next'
import { prisma } from '@/lib/prisma'
import { PublicSiteHeader } from '@/components/marketing/PublicSiteChrome'
import { FILLED_ANSWERS, isFilledAnswer } from '@/lib/regions/board-owner'
import { filledLink } from '@/lib/regions/board-owner-server'

export const metadata: Metadata = { title: 'Was the job filled?', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

type SP = Promise<Record<string, string | undefined>>

// Where the "Filled?" email's buttons land (/api/board-filled/<id> saves the answer first): thanks, and after a yes the second
// question, whether the hire came through the organization's board. Each answer is one more signed click.
export default async function BoardFilledPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams
  const id = sp.p ?? ''
  const job = id && !sp.bad
    ? await prisma.exclusiveJobPosting.findUnique({ where: { id }, select: { title: true, postedThroughInstitutionId: true } }).catch(() => null)
    : null
  const inst = job?.postedThroughInstitutionId
    ? await prisma.institution.findUnique({ where: { id: job.postedThroughInstitutionId }, select: { name: true, programBrandName: true } }).catch(() => null)
    : null
  const org = inst?.programBrandName || inst?.name || 'the organization'
  const q = sp.q === 'via' ? 'via' : sp.q === 'filled' ? 'filled' : null
  const a = isFilledAnswer(sp.a) ? sp.a : null

  let heading: string
  let body: string | null = null
  let ask: { question: string; q: 'filled' | 'via' } | null = null
  if (!job) {
    heading = 'This link has expired or is not valid.'
    body = 'Nothing was saved. If you meant to answer, reply to the email and we will record it.'
  } else if (sp.err) {
    heading = 'We could not save that just now.'
    body = 'Try the button again in a minute.'
    ask = { question: `Did you fill your ${job.title} job?`, q: 'filled' }
  } else if (!q || !a) {
    heading = `Did you fill your ${job.title} job?`
    ask = { question: '', q: 'filled' }
  } else if (q === 'filled' && a === 'yes') {
    heading = 'Thank you. One more question.'
    ask = { question: `Did the person you hired find the job through ${org}’s job board?`, q: 'via' }
  } else {
    heading = 'Thank you. That is all we needed.'
    body = `${org} sees the answers together, never one employer’s on its own page.`
  }

  return (
    <div className="flex flex-1 flex-col">
      <PublicSiteHeader />
      <main className="mx-auto w-full max-w-xl px-6 py-14 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-navy">{heading}</h1>
        {body && <p className="mt-3 text-muted-foreground">{body}</p>}
        {ask && job && (
          <>
            {ask.question && <p className="mt-6 text-lg font-medium text-ink">{ask.question}</p>}
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {FILLED_ANSWERS.map((o) => (
                <a key={o.key} href={filledLink(id, ask.q, o.key)} className="rounded-full border border-border bg-white px-6 py-3 font-semibold text-ink hover:bg-off-white">
                  {o.label}
                </a>
              ))}
            </div>
          </>
        )}
        {job && q && a && <p className="mt-8 text-xs text-muted-foreground">Answered by mistake? Use the buttons in the email again and the new answer replaces this one.</p>}
      </main>
    </div>
  )
}
