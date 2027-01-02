import { NextRequest, NextResponse } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { fileNeogovRelay, neogovRelayBoards, planNeogovRelay, type RelayFailure } from '@/lib/jobs/neogov-relay'
import { fileNationalRelay, planNationalRelay } from '@/lib/jobs/neogov-national-relay'
import { NATIONAL_RELAY_ID } from '@/lib/jobs/neogov-national-rules'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * The GitHub NEOGOV relay (.github/workflows/neogov-relay.yml, scripts/neogov-relay/run.mjs). governmentjobs.com does not answer
 * this app's servers, so a GitHub runner reads NEOGOV for us (src/lib/jobs/neogov-relay.ts):
 *   GET ?day=0-6           the boards to read that UTC weekday (default today): Louisville's agency pages on Tuesdays, that day's
 *                          metros' place searches, and last the national sitemap (kind 'sitemap').
 *   POST { id, phase: 'plan', pages }            from the list pages, which job pages to fetch.
 *   POST { id, phase: 'file', pages, failure }   list pages plus those job pages' JSON-LD: files the board.
 *   POST { id: 'national', phase: 'plan', keys, closed, day, failure }   the sitemap's job keys (`<id>/<slug>`): sweeps our rows of
 *                          the national feed and answers which job pages to fetch (src/lib/jobs/neogov-national-relay.ts).
 *                          The plan also answers `reportFetch`: extra job pages for the jobs report (version 4, 2027-01-02).
 *   POST { id: 'national', phase: 'file', pages, board }   up to 50 job pages' JSON-LD: the board files those in `board` (all when
 *                          absent), the jobs report (jobsreport_posting) files any it needs (src/lib/jobs/jobsreport-neogov-relay.ts).
 * `pages` is { url: text }. The old body { agency, pages } files an agency board.
 */
const RELAY_VERSION = 4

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
  let body: { id?: unknown; agency?: unknown; phase?: unknown; pages?: unknown; failure?: unknown; keys?: unknown; closed?: unknown; day?: unknown; board?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return NextResponse.json({ error: 'Body must be JSON.' }, { status: 400 })
  }
  const id = typeof body.id === 'string' ? body.id : typeof body.agency === 'string' ? `agency:${body.agency}` : null
  const f = body.failure as { url?: unknown; status?: unknown } | null | undefined
  const failure: RelayFailure = f && typeof f.url === 'string' && typeof f.status === 'number' ? { url: f.url, status: f.status } : null
  if (id === NATIONAL_RELAY_ID) {
    if (body.phase === 'plan') {
      const day = typeof body.day === 'number' && Number.isInteger(body.day) && body.day >= 0 && body.day <= 6 ? body.day : new Date().getUTCDay()
      return NextResponse.json(await planNationalRelay({ keys: body.keys, closed: body.closed === true, day, failure }))
    }
    const pages = body.pages
    if (!pages || typeof pages !== 'object' || Array.isArray(pages)) return NextResponse.json({ error: 'Send { id, phase: "file", pages: { url: text } }.' }, { status: 400 })
    const board = Array.isArray(body.board) ? body.board.filter((u): u is string => typeof u === 'string') : undefined
    return NextResponse.json(await fileNationalRelay(pages as Record<string, string>, new Date(), board))
  }
  const pages = body.pages
  if (!id || !pages || typeof pages !== 'object' || Array.isArray(pages)) {
    return NextResponse.json({ error: 'Send { id, phase, pages: { url: text } }.' }, { status: 400 })
  }
  const result = body.phase === 'plan'
    ? await planNeogovRelay(id, pages as Record<string, string>)
    : await fileNeogovRelay(id, pages as Record<string, string>, failure)
  if (!result) return NextResponse.json({ error: `No NEOGOV relay board ${id}.` }, { status: 404 })
  return NextResponse.json(result)
}
