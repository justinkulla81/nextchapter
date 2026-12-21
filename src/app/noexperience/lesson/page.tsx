import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { NOINDEX } from '@/lib/seo/canonical'
import { prisma } from '@/lib/prisma'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import { CrucibleLesson } from '@/components/crucible/CrucibleLesson'
import { getQaContent } from '@/lib/crucible/variants'
import { scoreQaSubmission } from '@/lib/crucible/scoring'
import { lessonDrills } from '@/lib/crucible/lesson-content'

export const metadata: Metadata = { ...NOINDEX, title: { absolute: 'The noexperienceneeded.ai lesson' } }
export const dynamic = 'force-dynamic'

// The lesson is built on the visitor's own finished attempt (the session
// cookie). Without one, it points them to the challenge first.
export default async function CrucibleLessonPage() {
  const cookieStore = await cookies()
  const id = cookieStore.get('crucible_session')?.value
  const s = id
    ? await prisma.crucibleSession.findUnique({
        where: { id },
        select: {
          id: true,
          variant: true,
          score: true,
          branch: true,
          qaTier: true,
          qaScenarioId: true,
          selectedOptionIds: true,
          verdict: true,
          qaReason: true,
          promptFeedback: true,
          datasetFeedback: true,
          resultsFeedback: true,
          fluencySubmission: true,
          fluencyFeedback: true,
          lessonCompletedAt: true,
        },
      })
    : null

  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>
      {s && s.variant && s.score != null ? (
        (() => {
          const variant = s.variant
          const content = getQaContent(variant, s.qaTier, s.qaScenarioId)
          const picked = (s.selectedOptionIds as string[] | null) ?? []
          const qa = scoreQaSubmission(variant, s.qaTier, { selectedOptionIds: picked, verdict: s.verdict ?? 'SHIP' }, s.qaScenarioId)
          return (
            <CrucibleLesson
              data={{
                sessionId: s.id,
                branch: s.branch ?? 'GROWTH',
                score: s.score,
                scenario: content,
                picked,
                verdict: s.verdict,
                reason: s.qaReason,
                caught: qa.defectDetection === 'exact',
                overblocked: qa.herringOutcome === 'overblocked',
                promptFeedback: s.promptFeedback,
                datasetFeedback: s.datasetFeedback,
                resultsFeedback: s.resultsFeedback,
                fluencySubmission: s.fluencySubmission,
                fluencyFeedback: s.fluencyFeedback,
                drills: lessonDrills(variant, s.id).map((d) => d.scenario.content),
                alreadyCompleted: !!s.lessonCompletedAt,
              }}
            />
          )
        })()
      ) : (
        <div className="mx-auto max-w-xl space-y-4 px-6 py-16 text-center">
          <h1 className="text-2xl font-semibold text-foreground">The lesson is built on your own answers.</h1>
          <p className="text-muted-foreground">
            Take the challenge first (five tasks, about 20 minutes). The lesson then walks through what you caught, what you
            missed and why, with practice, in about 20 minutes. Finish it and you can retake the challenge straight away.
          </p>
          <Link href="/noexperience/test" className="inline-flex rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white">
            Take the challenge
          </Link>
        </div>
      )}
    </div>
  )
}
