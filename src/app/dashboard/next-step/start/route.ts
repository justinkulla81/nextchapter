import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { captureServerEvent } from '@/lib/posthog/server'
import { nextStepEntry } from '@/lib/workforce/ai-retraining-data'

// "Start the course" on a member's "Your next step" note (src/lib/workforce/ai-retraining.ts): records the retraining seat as started
// (retraining_seat_started, counted per layoff on the rapid response progress page, and the use the $250 seat is charged on) and
// opens the course. The course must be in the organization the member came in through; anything else goes to Learn. A prefetch
// records nothing. Two narrow reads (the member's profile and the offering).

export async function GET(request: NextRequest) {
  const learn = new URL('/dashboard/learning', request.url)
  if (request.headers.get('next-router-prefetch') || request.headers.get('purpose') === 'prefetch') return new NextResponse(null, { status: 204 })
  const offeringId = request.nextUrl.searchParams.get('o') ?? ''
  if (!/^[a-z0-9]{8,40}$/i.test(offeringId)) return NextResponse.redirect(learn)
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.redirect(new URL(`/auth/login?next=${encodeURIComponent('/dashboard')}`, request.url))
  const profile = await prisma.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true, journeyDetails: true } })
  const entry = profile ? nextStepEntry(profile.journeyDetails) : null
  if (!profile || !entry) return NextResponse.redirect(learn)
  const offering = await prisma.trainingOffering.findUnique({ where: { id: offeringId }, select: { id: true, url: true, institutionId: true, status: true, institution: { select: { slug: true } } } })
  const ownOrg = offering && offering.status === 'ACTIVE' && (entry.kind === 'rapid' ? offering.institutionId === entry.institutionId : offering.institution.slug === entry.ownerSlug)
  if (!offering || !ownOrg) return NextResponse.redirect(learn)
  captureServerEvent(profile.id, 'retraining_seat_started', {
    institutionId: offering.institutionId,
    rapidResponseId: entry.kind === 'rapid' ? entry.rapidResponseId : null,
    offeringId: offering.id,
    via: entry.kind,
  })
  const url = offering.url && /^https?:\/\//i.test(offering.url) ? offering.url : learn.toString()
  return NextResponse.redirect(url)
}
