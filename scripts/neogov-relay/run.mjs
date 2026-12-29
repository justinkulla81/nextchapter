// The GitHub NEOGOV relay (2026-12-29). governmentjobs.com does not answer the app's servers (every request from Vercel's
// functions timed out connecting, December 2026), so this job, on a GitHub runner, asks the app for the NEOGOV agency boards to
// read (Louisville Metro Government, MSD), reads each one's job list and job pages from here, and posts the pages to the app
// (/api/admin/neogov-relay), which parses and files them through the regional feed (src/lib/jobs/regional-employer-feed.ts,
// runNeogovRelay). Of a job page only its schema.org JobPosting block is sent. One request a second; about 45 pages a run.
// No dependencies, no database access. Needs the repository secrets NEXTCHAPTER_URL and CRON_SECRET.

const UA = 'NextChapterResearch/1.0 (+https://launchyournextchapter.com/reports)'
const BASE = (process.env.NEXTCHAPTER_URL ?? '').replace(/\/$/, '')
const AUTH = { Authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` }
const PAUSE_MS = 1000
const MAX_JOBS = 300
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getText(url, headers = {}) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html', 'Accept-Language': 'en-US', ...headers }, signal: AbortSignal.timeout(20000) })
    return r.ok ? await r.text() : null
  } catch {
    return null
  }
}

/** The job links (`<id>/<slug>`) on one list page. */
export function jobKeys(html, agency) {
  const out = []
  for (const m of html.matchAll(new RegExp(`href="/careers/${agency}/jobs/(\\d+)/([^"?#]+)"`, 'g'))) out.push(`${m[1]}/${m[2]}`)
  return [...new Set(out)]
}

/** A job page's JSON-LD blocks, all the app reads of it. */
export function ldBlocks(html) {
  return [...html.matchAll(/<script[^>]*type="application\/ld(?:\+|&#x2B;|&#43;)json"[^>]*>[\s\S]*?<\/script>/gi)].map((m) => m[0]).join('\n')
}

export async function readBoard(b) {
  const pages = {}
  const keys = new Set()
  for (let page = 1; page <= b.maxPages; page++) {
    const url = `${b.listUrl}${page}`
    const html = await getText(url, { 'X-Requested-With': 'XMLHttpRequest' })
    if (html === null) break
    pages[url] = html
    const fresh = jobKeys(html, b.agency).filter((k) => !keys.has(k))
    if (fresh.length === 0) break
    for (const k of fresh) keys.add(k)
    await sleep(PAUSE_MS)
  }
  let read = 0
  for (const k of [...keys].slice(0, MAX_JOBS)) {
    const url = `${b.jobPrefix}${k}`
    const html = await getText(url)
    if (html) { pages[url] = ldBlocks(html); read++ }
    await sleep(PAUSE_MS)
  }
  console.log(`${b.employer}: ${Object.keys(pages).length - read} list pages, ${keys.size} jobs listed, ${read} job pages read`)
  return pages
}

async function main() {
  if (!BASE || !process.env.CRON_SECRET) { console.error('Set NEXTCHAPTER_URL and CRON_SECRET in the repository secrets.'); process.exit(1) }
  const due = await fetch(`${BASE}/api/admin/neogov-relay`, { headers: AUTH })
  // Before the batch deploy that carries the endpoint, the app has no such route: nothing to do yet, not a failure.
  if (due.status === 404) { console.log('The app has no /api/admin/neogov-relay yet (waiting for the deploy); nothing read.'); return }
  if (!due.ok) { console.error(`The app answered ${due.status} for the board list.`); process.exit(1) }
  const { boards } = await due.json()
  for (const b of boards) {
    const pages = await readBoard(b)
    const r = await fetch(`${BASE}/api/admin/neogov-relay`, {
      method: 'POST',
      headers: { ...AUTH, 'Content-Type': 'application/json' },
      body: JSON.stringify({ agency: b.agency, pages }),
    })
    if (!r.ok) { console.error(`The app answered ${r.status} when filing ${b.employer}.`); process.exitCode = 1; continue }
    console.log(`Filed ${b.employer}: ${JSON.stringify(await r.json())}`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
