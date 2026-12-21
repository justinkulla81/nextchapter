import { NextResponse, type NextRequest } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'

export const maxDuration = 60
export const dynamic = 'force-dynamic'

// Keyed fetch for Claude's cloud sessions. The Census and BLS API keys live only in Vercel (sensitive, unreadable from a
// session). A session sends the request it wants, this route adds the key on the server and returns the answer, so
// nobody pastes a key anywhere. Bearer NC_OPS_TOKEN; only the hosts listed here; the key is never returned.
// Body: { host: 'api.census.gov' | 'api.bls.gov' | 'api.anthropic.com', path: '/data/...', query?: {..}, body?: {..} }
// Census is a GET (key added to the query); BLS is a POST (registrationkey added to the body).
// Anthropic is the Message Batches API only (owner-approved batch jobs such as scripts/workforce/college-contacts.ts):
// POST /v1/messages/batches with a body creates a batch, GET /v1/messages/batches/<id>[/results] reads one.
const MAX_BYTES = 4_000_000

export async function POST(request: NextRequest) {
  if (!isBearerAuthorized(request.headers.get('authorization'), process.env.NC_OPS_TOKEN)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  let input: { host?: string; path?: string; query?: Record<string, string>; body?: Record<string, unknown> }
  try {
    input = await request.json()
  } catch {
    return NextResponse.json({ error: 'Send JSON.' }, { status: 400 })
  }
  const path = input.path ?? ''
  if (!path.startsWith('/') || path.includes('..') || path.includes('//')) {
    return NextResponse.json({ error: 'Bad path.' }, { status: 400 })
  }

  let upstream: Response
  try {
    if (input.host === 'api.census.gov') {
      const url = new URL(`https://api.census.gov${path}`)
      for (const [k, v] of Object.entries(input.query ?? {})) if (k !== 'key') url.searchParams.set(k, String(v))
      if (process.env.CENSUS_API_KEY) url.searchParams.set('key', process.env.CENSUS_API_KEY)
      upstream = await fetch(url, { signal: AbortSignal.timeout(50_000), cache: 'no-store' })
    } else if (input.host === 'api.bls.gov') {
      const body = { ...(input.body ?? {}), registrationkey: process.env.BLS_API_KEY }
      upstream = await fetch(`https://api.bls.gov${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(50_000),
        cache: 'no-store',
      })
    } else if (input.host === 'api.anthropic.com') {
      if (!/^\/v1\/messages\/batches(\/msgbatch_[A-Za-z0-9]+(\/results)?)?$/.test(path)) {
        return NextResponse.json({ error: 'Only the Message Batches API.' }, { status: 400 })
      }
      const create = path === '/v1/messages/batches'
      if (create && !input.body) return NextResponse.json({ error: 'Send the batch as body.' }, { status: 400 })
      upstream = await fetch(`https://api.anthropic.com${path}`, {
        method: create ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': process.env.ANTHROPIC_API_KEY ?? '' },
        ...(create ? { body: JSON.stringify(input.body) } : {}),
        signal: AbortSignal.timeout(50_000),
        cache: 'no-store',
      })
    } else {
      return NextResponse.json({ error: 'Host not allowed.' }, { status: 400 })
    }
  } catch (e) {
    return NextResponse.json({ error: `Upstream failed: ${e instanceof Error ? e.message : 'unknown'}` }, { status: 502 })
  }
  const text = (await upstream.text()).slice(0, MAX_BYTES)
  return new NextResponse(text, {
    status: upstream.status,
    headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'text/plain', 'Cache-Control': 'no-store' },
  })
}
