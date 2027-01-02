/* eslint-disable @next/next/no-img-element */
import 'server-only'
import { handwritingUrl } from '@/lib/email/handwriting'
import { checkinNoteText } from '@/lib/email/margin-note-text'
import { getWeeklyProgress } from '@/lib/weekly/cached-progress'
import type { PrivacyTier } from '@prisma/client'

// The handwritten aside in the Home note. It streams in after the page (inside Suspense) and shares one computation with "Your effort
// this week" and the plan (lib/weekly/cached-progress.ts), so the note never waits on the sprint. A failed read renders nothing.

interface Props {
  candidateId: string
  weekNumber: number
  privacyTier: PrivacyTier
  confidentialSearchMode: boolean
}

async function progress({ candidateId, weekNumber, privacyTier, confidentialSearchMode }: Props) {
  try {
    return await getWeeklyProgress(candidateId, weekNumber, privacyTier, confidentialSearchMode)
  } catch {
    return null
  }
}

/** The handwritten aside under the note's label: a plain reading of the same two numbers. Nothing when the image cannot be signed. */
export async function HomeNoteAside(props: Props) {
  const p = await progress(props)
  if (!p || p.weeklyPointsTarget <= 0) return null
  const text = checkinNoteText(p.weeklyPoints, p.weeklyPointsTarget)
  const src = handwritingUrl('', text)
  if (!src) return null
  return <img src={src} alt={text} height={30} className="h-[30px] w-auto" />
}
