import { NextResponse } from 'next/server'
import { BADGE_MIN_SCORE, BADGE_TRACK_LABEL, NEN_BASE_URL, badgeName } from '@/lib/crucible/proof'
import type { CrucibleVariantKey } from '@/lib/crucible/variants'

// Open Badges 2.0 BadgeClass, one per track (/badge/class/code, /marketing, ...).
export const dynamic = 'force-static'
export function generateStaticParams() {
  return Object.keys(BADGE_TRACK_LABEL).map((k) => ({ track: k.toLowerCase() }))
}

export async function GET(_req: Request, { params }: { params: Promise<{ track: string }> }) {
  const { track } = await params
  const variant = track.toUpperCase() as CrucibleVariantKey
  if (!(variant in BADGE_TRACK_LABEL)) return NextResponse.json({ error: 'Unknown badge' }, { status: 404 })
  return NextResponse.json(
    {
      '@context': 'https://w3id.org/openbadges/v2',
      type: 'BadgeClass',
      id: `${NEN_BASE_URL}/badge/class/${track}`,
      name: badgeName(variant),
      description: `Scored ${BADGE_MIN_SCORE} or more on the noexperienceneeded.ai challenge (${BADGE_TRACK_LABEL[variant]} track): judging an AI's work, prompting, data reading, test-result reading and getting a better answer from an AI, with AI allowed.`,
      image: `${NEN_BASE_URL}/badge/image`,
      criteria: {
        narrative: `Finish all five tasks of the noexperienceneeded.ai challenge with a score of ${BADGE_MIN_SCORE} or more out of 100. The judging task is scored by a fixed answer key; the other tasks are graded by AI against a written rubric, with borderline answers graded twice.`,
      },
      issuer: `${NEN_BASE_URL}/badge/issuer`,
      tags: ['AI literacy', 'judgment', 'prompting', 'data analysis', 'entry level'],
    },
    { headers: { 'Content-Type': 'application/ld+json' } }
  )
}
