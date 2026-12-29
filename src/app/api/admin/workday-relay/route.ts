import { NextRequest, NextResponse } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { saveWorkdayRelay, workdayRelayDue, WORKDAY_RELAY_BATCH, type WorkdayRelayAnswer } from '@/lib/jobs/board-discovery'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * The GitHub Workday relay (.github/workflows/workday-relay.yml, scripts/workday-relay/run.mjs). Workday's Cloudflare challenges
 * this app's addresses, so the job checks blocked Workday sites from GitHub's: GET lists the sites due, POST files the answers.
 */
function authorized(request: NextRequest): boolean {
  return isBearerAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = Number(request.nextUrl.searchParams.get('limit')) || WORKDAY_RELAY_BATCH
  return NextResponse.json({ boards: await workdayRelayDue(limit) })
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: { answers?: WorkdayRelayAnswer[] }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 })
  }
  if (!Array.isArray(body.answers)) return NextResponse.json({ error: 'Send { answers: [...] }.' }, { status: 400 })
  return NextResponse.json(await saveWorkdayRelay(body.answers))
}
