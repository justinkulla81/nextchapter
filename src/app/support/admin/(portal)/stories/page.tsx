import type { Prisma } from '@prisma/client'
import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { latestPlaybook } from '@/lib/stories/playbook'
import { STORY_STAGES } from '@/lib/stories/story-text'
import { StoriesView } from '@/components/admin/StoriesView'

export const metadata = { title: 'Career stories' }
// The themes button waits for one AI call over every story.
export const maxDuration = 300

const SHOWN = 40
const SELECT = { id: true, stage: true, title: true, who: true, story: true, outcome: true, industry: true, details: true, themes: true, dos: true, donts: true, status: true, reviewReason: true, createdAt: true, source: { select: { personName: true, headline: true, employer: true, profileUrl: true, sourceUrl: true, rfcMessageId: true } } } as const

// Reads: at most 40 stories and 20 waiting ones (~4 KB each), one playbook row and two small counts, on an admin-only page.
export default async function CareerStoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin()
  const params = await searchParams
  const q = (params.q ?? '').trim().slice(0, 200)
  const stage = STORY_STAGES.find((s) => s === params.stage) ?? null
  const theme = params.theme ?? ''
  const contains = { contains: q, mode: 'insensitive' as const }
  const where: Prisma.CareerStoryWhereInput = {
    status: 'ready',
    ...(stage ? { stage } : {}),
    ...(theme ? { themes: { has: theme } } : {}),
    ...(q ? { OR: [{ title: contains }, { who: contains }, { story: contains }, { outcome: contains }, { industry: contains }] } : {}),
  }
  const [stories, matching, total, waiting, themeCounts, playbook] = await Promise.all([
    prisma.careerStory.findMany({ where, orderBy: { createdAt: 'desc' }, take: SHOWN, select: SELECT }),
    prisma.careerStory.count({ where }),
    prisma.careerStory.count({ where: { status: 'ready' } }),
    prisma.careerStory.findMany({ where: { status: 'review' }, orderBy: { createdAt: 'asc' }, take: 20, select: SELECT }),
    prisma.$queryRaw<{ theme: string; n: number }[]>`SELECT unnest("themes") AS theme, count(*)::int AS n FROM "CareerStory" WHERE "status" = 'ready' GROUP BY 1 ORDER BY 2 DESC`,
    latestPlaybook(),
  ])
  return <StoriesView {...{ q, stage, theme, stories, matching, total, waiting, themeCounts, playbook }} />
}
