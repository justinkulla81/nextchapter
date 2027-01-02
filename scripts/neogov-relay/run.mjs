// The GitHub NEOGOV relay (2026-12-29; every covered metro from 2026-12-31). governmentjobs.com does not answer the app's servers
// (every request from Vercel's functions timed out connecting, December 2026), so this job, on a GitHub runner, asks the app for
// the day's NEOGOV boards (/api/admin/neogov-relay?day=<UTC weekday>): Louisville's agency pages on Tuesdays, and each day about a
// seventh of the covered metros' place searches, so every metro is read once a week. For each board it reads the list pages,
// posts them to the app to learn which job pages to fetch (new jobs in the metro whose titles pass the feed's screen), fetches only
// those, and posts the list pages and those job pages' schema.org JobPosting blocks to the app, which files them
// (src/lib/jobs/neogov-relay.ts). Last, the national sitemap (2026-12-31): it reads the sitemap, posts its job keys to learn which job
// pages to fetch (the day's seventh of the jobs, new to us, titles that pass the screen), fetches those and posts their JSON-LD in
// batches (src/lib/jobs/neogov-national-relay.ts). The same sitemap and job pages feed the jobs report's NEOGOV rows (2027-01-02),
// plus up to 700 extra job pages a day the report needs (white-collar titles at every level the board leaves out), fetched after
// the board's (src/lib/jobs/jobsreport-neogov-relay.ts). One request a second; at most MAX_REQUESTS requests and MAX_MINUTES a run, then
// it stops.
// No dependencies, no database access. Needs the repository secrets NEXTCHAPTER_URL and CRON_SECRET.

const UA = 'NextChapterResearch/1.0 (+https://launchyournextchapter.com/reports)'
const BASE = (process.env.NEXTCHAPTER_URL ?? '').replace(/\/$/, '')
const AUTH = { Authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` }
const PAUSE_MS = 1000
// Metros' list pages (279-506 a day) and their new jobs' pages (up to ~1,500 in the first week, ~300 after), then the sitemap and up to
// 700 national job pages: ~3,000 requests on the busiest day of the first week, ~1,000 after. The jobs report's extra pages (at most 700
// a day: ~700 while its backlog of ~7,000 clears over about two weeks, ~150 after) come last and take what the caps leave. Raised from 2,700 / 50 min for the national
// share (2026-12-31); the workflow's timeout is 80 minutes.
const MAX_REQUESTS = 3400
const MAX_MINUTES = 65
/** Vercel takes request bodies up to 4.5 MB. */
const MAX_BODY = 4_200_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const started = Date.now()
let requests = 0
const outOfBudget = () => requests >= MAX_REQUESTS || Date.now() - started > MAX_MINUTES * 60_000

/** A page's text, or its failure ({ status }, 0 for no answer). One request a second. */
async function getPage(url, headers = {}) {
  requests++
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html', 'Accept-Language': 'en-US', ...headers }, signal: AbortSignal.timeout(20000) })
    return r.ok ? { text: await r.text() } : { status: r.status }
  } catch {
    return { status: 0 }
  } finally {
    await sleep(PAUSE_MS)
  }
}

/** The job links (`<id>/<slug>`) on one list page, by the board's link pattern. */
export function jobKeys(html, jobLink) {
  return [...new Set([...html.matchAll(new RegExp(jobLink, 'g'))].map((m) => `${m[1]}/${m[2]}`))]
}

/** A list page without what the app does not read (scripts, styles, comments, aria labels, runs of white space). */
export function compact(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/ aria-label="[^"]*"/g, '')
    .replace(/\s+/g, ' ')
}

/** A job page's JSON-LD blocks, all the app reads of it. */
export function ldBlocks(html) {
  return [...html.matchAll(/<script[^>]*type="application\/ld(?:\+|&#x2B;|&#43;)json"[^>]*>[\s\S]*?<\/script>/gi)].map((m) => m[0]).join('\n')
}

/** Every list page of a board, until a page adds no new job. Stops (incomplete) at a failed page or the run's budget. */
async function readLists(b) {
  const pages = {}
  let failure = null
  for (const list of b.lists) {
    const seen = new Set()
    for (let page = 1; page <= list.maxPages; page++) {
      if (outOfBudget()) return { pages, failure, stopped: true }
      const url = `${list.url}${page}`
      const r = await getPage(url, { 'X-Requested-With': 'XMLHttpRequest' })
      if (r.text === undefined) { failure = { url, status: r.status }; return { pages, failure, stopped: false } }
      pages[url] = compact(r.text)
      const fresh = jobKeys(r.text, b.jobLink).filter((k) => !seen.has(k))
      if (fresh.length === 0) break
      for (const k of fresh) seen.add(k)
    }
  }
  return { pages, failure, stopped: false }
}

async function post(body) {
  const json = JSON.stringify(body)
  if (json.length > MAX_BODY) return { error: `body of ${json.length} bytes is over the app's limit` }
  const r = await fetch(`${BASE}/api/admin/neogov-relay`, { method: 'POST', headers: { ...AUTH, 'Content-Type': 'application/json' }, body: json })
  if (!r.ok) return { error: `the app answered ${r.status}` }
  return { result: await r.json() }
}

async function relayBoard(b) {
  const { pages, failure, stopped } = await readLists(b)
  // Cut short by the budget: post nothing; the board is read again next week.
  if (stopped) { console.log(`${b.employer}: stopped at the run's budget, nothing filed`); return false }
  let fetched = 0, wanted = 0
  if (!failure) {
    const plan = await post({ id: b.id, phase: 'plan', pages })
    if (plan.error) { console.error(`${b.employer}: plan failed, ${plan.error}`); process.exitCode = 1; return true }
    wanted = plan.result.fetch.length
    if (plan.result.complete) {
      for (const url of plan.result.fetch) {
        if (outOfBudget()) break
        const r = await getPage(url)
        if (r.text !== undefined) { pages[url] = ldBlocks(r.text); fetched++ }
      }
    }
  }
  // Filed even when a list page failed: the app records the failure and archives nothing.
  const filed = await post({ id: b.id, phase: 'file', pages, failure })
  if (filed.error) { console.error(`${b.employer}: filing failed, ${filed.error}`); process.exitCode = 1; return true }
  const listPages = Object.keys(pages).length - fetched
  console.log(`${b.employer}: ${listPages} list pages${failure ? ` (page failed: ${failure.status || 'no answer'})` : ''}, ${fetched} of ${wanted} job pages, filed ${JSON.stringify(filed.result)}`)
  return true
}

/** The job keys (`<id>/<slug>`) of a sitemap, by the board's link pattern. */
export function sitemapKeys(xml, jobLink) {
  return jobKeys(xml, jobLink)
}

/** Whether a sitemap read ended (a cut-off body is never taken as the whole list). */
export const sitemapClosed = (xml) => /<\/urlset>\s*$/.test(xml)

/** The national sitemap: the keys to the app, then the job pages it asks for, posted in batches as they are read. */
async function relaySitemap(b, day) {
  if (outOfBudget()) { console.log(`${b.employer}: stopped at the run's budget, nothing read`); return false }
  const r = await getPage(b.sitemap, { Accept: 'application/xml,text/xml,*/*' })
  const failure = r.text === undefined ? { url: b.sitemap, status: r.status } : null
  const keys = r.text === undefined ? [] : sitemapKeys(r.text, b.jobLink)
  const plan = await post({ id: b.id, phase: 'plan', keys, closed: r.text !== undefined && sitemapClosed(r.text), day: Number(day), failure })
  if (plan.error) { console.error(`${b.employer}: plan failed, ${plan.error}`); process.exitCode = 1; return true }
  const { fetch: wanted = [], reportFetch = [], ...summary } = plan.result
  console.log(`${b.employer}: ${keys.length} jobs listed${failure ? ` (sitemap failed: ${failure.status || 'no answer'})` : ''}, plan ${JSON.stringify(summary)}`)
  // The board's pages first, then the extra pages only the jobs report needs (app version 4); each page is fetched once and posted
  // once, with `board` naming the pages the board files (the report is offered all of them).
  const queue = fetchQueue(wanted, reportFetch)
  let batch = {}, boardUrls = [], fetched = 0, fetchedBoard = 0, created = 0, reported = 0
  const flush = async () => {
    if (Object.keys(batch).length === 0) return
    const filed = await post({ id: b.id, phase: 'file', pages: batch, board: boardUrls })
    batch = {}
    boardUrls = []
    if (filed.error) { console.error(`${b.employer}: filing failed, ${filed.error}`); process.exitCode = 1; return }
    created += filed.result.created ?? 0
    reported += (filed.result.report?.inserted ?? 0) + (filed.result.report?.reopened ?? 0)
  }
  for (const { url, board } of queue) {
    if (outOfBudget()) break
    const page = await getPage(url)
    if (page.text === undefined) continue
    batch[url] = ldBlocks(page.text)
    if (board) { boardUrls.push(url); fetchedBoard++ }
    fetched++
    if (Object.keys(batch).length >= b.fileBatch) await flush()
  }
  await flush()
  console.log(`${b.employer}: ${fetchedBoard} of ${wanted.length} board job pages, ${fetched - fetchedBoard} of ${reportFetch.length} jobs-report pages; ${created} filed on the board, ${reported} in the jobs report${fetched < queue.length ? ' (the rest are asked for again next week)' : ''}`)
  return !outOfBudget()
}

/** The job pages to fetch for the sitemap, in order: the board's, then the jobs report's extra ones, each url once. */
export function fetchQueue(boardUrls, reportUrls = []) {
  const seen = new Set()
  const out = []
  for (const [urls, board] of [[boardUrls, true], [reportUrls, false]]) {
    for (const url of urls) {
      if (seen.has(url)) continue
      seen.add(url)
      out.push({ url, board })
    }
  }
  return out
}

async function main() {
  if (!BASE || !process.env.CRON_SECRET) { console.error('Set NEXTCHAPTER_URL and CRON_SECRET in the repository secrets.'); process.exit(1) }
  const day = /^[0-6]$/.test(process.env.RELAY_DAY ?? '') ? process.env.RELAY_DAY : String(new Date().getUTCDay())
  const due = await fetch(`${BASE}/api/admin/neogov-relay?day=${day}`, { headers: AUTH })
  // Before the batch deploy that carries the endpoint (or this version of it), there is nothing to do yet: not a failure.
  if (due.status === 404) { console.log('The app has no /api/admin/neogov-relay yet (waiting for the deploy); nothing read.'); return }
  if (!due.ok) { console.error(`The app answered ${due.status} for the board list.`); process.exit(1) }
  const list = await due.json()
  if (!(list.version >= 2)) { console.log('The app still runs the earlier relay route (waiting for the deploy); nothing read.'); return }
  console.log(`Day ${list.day}: ${list.boards.length} boards`)
  let done = 0
  for (const b of list.boards) {
    if (outOfBudget() || !(await (b.kind === 'sitemap' ? relaySitemap(b, list.day) : relayBoard(b)))) break
    done++
  }
  console.log(`Read ${done} of ${list.boards.length} boards with ${requests} requests in ${Math.round((Date.now() - started) / 60000)} min`)
  if (done < list.boards.length) console.log(`Stopped at the run's budget (${MAX_REQUESTS} requests, ${MAX_MINUTES} min); the rest are read next week.`)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
