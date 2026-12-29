import { NextRequest, NextResponse } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { neogovRelayBoards, runNeogovRelay } from '@/lib/jobs/regional-employer-feed'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * The GitHub NEOGOV relay (.github/workflows/neogov-relay.yml, scripts/neogov-relay/run.mjs). governmentjobs.com does not answer
 * this app's servers, so the job reads Louisville's NEOGOV agency pages from GitHub's: GET lists the boards to read, POST hands
 * one board's fetched pages ({ agency, pages: { url: text } }) to the regional feed, which files the jobs.
 */
function authorized(request: NextRequest): boolean {
  return isBearerAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ boards: neogovRelayBoards() })
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: { agency?: unknown; pages?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 })
  }
  const pages = body.pages
  if (typeof body.agency !== 'string' || !pages || typeof pages !== 'object' || Array.isArray(pages)) {
    return NextResponse.json({ error: 'Send { agency, pages: { url: text } }.' }, { status: 400 })
  }
  const result = await runNeogovRelay(body.agency, pages as Record<string, string>)
  if (!result) return NextResponse.json({ error: `No NEOGOV board for agency ${body.agency}.` }, { status: 404 })
  return NextResponse.json(result)
}
