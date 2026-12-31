import { NextRequest, NextResponse } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { fileNeogovRelay, neogovRelayBoards, planNeogovRelay, type RelayFailure } from '@/lib/jobs/neogov-relay'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * The GitHub NEOGOV relay (.github/workflows/neogov-relay.yml, scripts/neogov-relay/run.mjs). governmentjobs.com does not answer
 * this app's servers, so a GitHub runner reads NEOGOV for us (src/lib/jobs/neogov-relay.ts):
 *   GET ?day=0-6           the boards to read that UTC weekday (default today): Louisville's agency pages on Tuesdays, and that
 *                          day's metros' place searches.
 *   POST { id, phase: 'plan', pages }            from the list pages, which job pages to fetch.
 *   POST { id, phase: 'file', pages, failure }   list pages plus those job pages' JSON-LD: files the board.
 * `pages` is { url: text }. The old body { agency, pages } files an agency board.
 */
const RELAY_VERSION = 2

function authorized(request: NextRequest): boolean {
  return isBearerAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const asked = request.nextUrl.searchParams.get('day')
  const day = asked !== null && /^[0-6]$/.test(asked) ? Number(asked) : new Date().getUTCDay()
  return NextResponse.json({ version: RELAY_VERSION, day, boards: neogovRelayBoards(day) })
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: { id?: unknown; agency?: unknown; phase?: unknown; pages?: unknown; failure?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 })
  }
  const id = typeof body.id === 'string' ? body.id : typeof body.agency === 'string' ? `agency:${body.agency}` : null
  const pages = body.pages
  if (!id || !pages || typeof pages !== 'object' || Array.isArray(pages)) {
    return NextResponse.json({ error: 'Send { id, phase, pages: { url: text } }.' }, { status: 400 })
  }
  const f = body.failure as { url?: unknown; status?: unknown } | null | undefined
  const failure: RelayFailure = f && typeof f.url === 'string' && typeof f.status === 'number' ? { url: f.url, status: f.status } : null
  const result = body.phase === 'plan'
    ? await planNeogovRelay(id, pages as Record<string, string>)
    : await fileNeogovRelay(id, pages as Record<string, string>, failure)
  if (!result) return NextResponse.json({ error: `No NEOGOV relay board ${id}.` }, { status: 404 })
  return NextResponse.json(result)
}
