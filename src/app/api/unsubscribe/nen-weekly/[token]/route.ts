import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { verifyWeeklyUnsubscribeToken } from '@/lib/crucible/weekly-token'

/** The unsubscribe link in the NEN weekly challenge email. Opts out every attempt with the same email. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  try {
    const sessionId = verifyWeeklyUnsubscribeToken(token)
    const session = sessionId ? await prisma.crucibleSession.findUnique({ where: { id: sessionId }, select: { id: true, email: true } }) : null
    if (session) {
      await prisma.crucibleSession.updateMany({
        where: session.email ? { email: session.email, weeklyOptOutAt: null } : { id: session.id },
        data: { weeklyOptOutAt: new Date() },
      })
      captureServerEvent(session.id, 'crucible_weekly_opted_out', { sessionId: session.id, from: 'email' })
    }
  } catch (error) {
    console.error('nen weekly unsubscribe failed:', error instanceof Error ? error.message : error)
  }
  return new NextResponse(
    `<!doctype html><html><body style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 64px auto; padding: 0 24px; color: #111;"><p>You won't get the weekly challenge email any more.</p><p><a href="https://launchyournextchapter.com/noexperience/weekly">This week's challenge is still here</a></p></body></html>`,
    { headers: { 'content-type': 'text/html' } }
  )
}

/** RFC 8058 one-click unsubscribe. Same opt-out. */
export const POST = GET
