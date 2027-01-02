import 'server-only'
import { getWeeklyProgress } from '@/lib/weekly/cached-progress'
import { loadCoachList, loadPlatformFacts } from '@/lib/weekly-coach/list'
import { loadCoach } from '@/lib/weekly-coach/load'
import { bestTimeLine, fractionalLine, learningLine } from '@/lib/weekly-coach/noticed'
import type { PrivacyTier } from '@prisma/client'
import { CoachListCard } from './CoachListCard'
import { EffortCard } from './EffortCard'

// The two cards under Home's note for searching members. Both stream in after the page and leave themselves out if a read fails.

export async function HomeCoachList({ candidateId }: { candidateId: string }) {
  const list = await loadCoachList(candidateId).catch((e) => { console.error('Coach list unavailable:', e); return null })
  return list && <CoachListCard list={list} />
}

export async function HomeEffort({ candidateId, weekNumber, privacyTier, confidentialSearchMode, showPoints, streak }: {
  candidateId: string; weekNumber: number; privacyTier: PrivacyTier; confidentialSearchMode: boolean; showPoints: boolean; streak: number
}) {
  const [progress, coach, platforms] = await Promise.all([
    showPoints ? getWeeklyProgress(candidateId, weekNumber, privacyTier, confidentialSearchMode).catch(() => null) : null,
    loadCoach(candidateId).catch(() => null),
    loadPlatformFacts(candidateId).catch(() => []),
  ])
  const noticed = [
    { label: 'Best time to write', text: coach && bestTimeLine(coach.sent) },
    { label: 'Learning', text: coach && learningLine(platforms, coach.outreach28) },
    { label: 'Fractional work', text: fractionalLine(platforms) },
  ].flatMap((n) => (n.text ? [{ label: n.label, text: n.text }] : []))
  const minutes = progress && progress.weeklyPointsTarget > 0 ? { done: progress.weeklyPoints, target: progress.weeklyPointsTarget } : null
  if (!minutes && !noticed.length) return null
  return <EffortCard minutes={minutes} streak={showPoints ? streak : 0} noticed={noticed} />
}

export function CoachCardsSkeleton() {
  return <div aria-hidden className="h-56 rounded-2xl border border-border bg-muted/30" />
}
