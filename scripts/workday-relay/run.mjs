// The GitHub Workday relay (owner, 2026-12-29). Workday's Cloudflare challenges Vercel's addresses, so this job, on a GitHub
// runner, asks the app for the blocked Workday sites due, makes each site's one-job list request from here, and posts the answers
// back to the app, which files them (src/lib/jobs/board-discovery.ts, saveWorkdayRelay). No dependencies, no database access.
// Needs the repository secrets NEXTCHAPTER_URL and CRON_SECRET (the same ones browser-warn-sync uses).

const UA = 'NextChapterResearch/1.0 (+https://launchyournextchapter.com/reports)'
const BASE = (process.env.NEXTCHAPTER_URL ?? '').replace(/\/$/, '')
const AUTH = { Authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` }
// One request at a time, 4 s apart. On 2026-12-29 two at a time with 1 s pauses drew a challenge for 284 of 300 sites; one at a time
// 4 s apart drew one for 6 of 68 over five minutes, with no build-up.
const WORKERS = 1
const PAUSE_MS = 4000
const BATCH = 150
const POST_CHUNK = 50
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Keeps what the app reads (total, the first job's path, the "United States" facet counts), so 300 answers stay small. */
export function trimBody(d) {
  if (!d || typeof d !== 'object') return null
  const us = []
  const walk = (vs) => { for (const v of vs ?? []) { if (/^united states/i.test(v.descriptor ?? '')) us.push({ descriptor: v.descriptor, count: v.count ?? 0 }); walk(v.values) } }
  for (const f of d.facets ?? []) walk(f.values)
  const first = d.jobPostings?.[0]?.externalPath
  return { total: d.total ?? 0, jobPostings: first ? [{ externalPath: first }] : [], facets: us.length ? [{ values: us }] : [] }
}

async function check(key) {
  const [tenant, wd, site] = key.split('|')
  const api = `https://${tenant}.${wd}.myworkdayjobs.com/wday/cxs/${tenant}/${site}`
  try {
    const r = await fetch(`${api}/jobs`, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': 'en-US' },
      body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: '' }),
      signal: AbortSignal.timeout(20000),
    })
    const cfMitigated = r.headers.get('cf-mitigated')
    const body = r.ok ? trimBody(await r.json().catch(() => null)) : null
    let hiringOrg = null
    const path = body?.jobPostings?.[0]?.externalPath
    if (body && body.total > 0 && path) {
      await sleep(PAUSE_MS)
      const j = await fetch(`${api}${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) }).catch(() => null)
      if (j?.ok) hiringOrg = (await j.json().catch(() => null))?.hiringOrganization?.name ?? null
    }
    return { status: r.status, cfMitigated, body, hiringOrg }
  } catch {
    return { status: 0, cfMitigated: null, body: null, hiringOrg: null }
  }
}

async function checkAll(boards) {
  const out = new Map()
  let next = 0
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (next < boards.length) {
      const b = boards[next++]
      out.set(b.id, { id: b.id, ...(await check(b.key)) })
      await sleep(PAUSE_MS)
    }
  }))
  return out
}

const challenged = (a) => /challenge/i.test(a.cfMitigated ?? '') || a.status === 429 || a.status === 503 || a.status === 0

async function main() {
  if (!BASE || !process.env.CRON_SECRET) { console.error('Set NEXTCHAPTER_URL and CRON_SECRET in the repository secrets.'); process.exit(1) }
  const due = await fetch(`${BASE}/api/admin/workday-relay?limit=${BATCH}`, { headers: AUTH })
  // Before the batch deploy that carries the endpoint, the app has no such route: nothing to do yet, not a failure.
  if (due.status === 404) { console.log('The app has no /api/admin/workday-relay yet (waiting for the deploy); nothing checked.'); return }
  if (!due.ok) { console.error(`The app answered ${due.status} for the due list.`); process.exit(1) }
  const { boards } = await due.json()
  console.log(`${boards.length} blocked Workday sites due`)
  const answers = await checkAll(boards)
  // The challenge falls on requests, not sites: the ones challenged get one more try at the end of the run.
  const retry = boards.filter((b) => challenged(answers.get(b.id)))
  if (retry.length) {
    await sleep(60000)
    for (const [id, a] of await checkAll(retry)) if (!challenged(a)) answers.set(id, a)
  }
  const all = [...answers.values()]
  const tally = { answered: all.filter((a) => a.status >= 200 && a.status < 300).length, challenged: all.filter(challenged).length, other: 0 }
  tally.other = all.length - tally.answered - tally.challenged
  console.log(`From this runner: ${JSON.stringify(tally)} (${retry.length} retried)`)
  const totals = { answers: 0, checked: 0, live: 0, stillChallenged: 0, rateLimited: 0, unknown: 0 }
  for (let i = 0; i < all.length; i += POST_CHUNK) {
    const r = await fetch(`${BASE}/api/admin/workday-relay`, {
      method: 'POST',
      headers: { ...AUTH, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: all.slice(i, i + POST_CHUNK) }),
    })
    if (!r.ok) { console.error(`The app answered ${r.status} when filing answers ${i}-${i + POST_CHUNK}.`); process.exitCode = 1; continue }
    const s = await r.json()
    for (const k of Object.keys(totals)) totals[k] += s[k] ?? 0
  }
  console.log(`Filed: ${JSON.stringify(totals)}`)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
