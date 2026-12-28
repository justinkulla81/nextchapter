/**
 * Today's list of pages to ask Google Search Console to index (Request indexing allows about 10 a day): role and city hub pages, top
 * employers, then the latest layoffs (the MIX in src/lib/seo/daily-index-list.ts), until there are 10.
 *
 *   npx tsx scripts/seo/daily-index-list.ts              prints today's list as JSON
 *   npx tsx scripts/seo/daily-index-list.ts --mark <url> [<url> ...]   records that those were requested
 *   options: --n 10   --state ~/nextchapter-seo/gsc-requested.json
 *
 * Reads only public pages: two sitemaps and /top-employers. What was already requested is kept in a small JSON file on this computer.
 * The daily run that clicks Request indexing in Chrome uses this (it is a scheduled task, see the Search Console notes in memory).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname } from 'node:path'
import { DAILY_LIST_SIZE, employerLinks, hubPages, parseSitemapEntries, pickMixedList, type Requested } from '../../src/lib/seo/daily-index-list'

const SITE = 'https://launchyournextchapter.com'
const arg = (k: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null }
const statePath = (arg('--state') ?? `${homedir()}/nextchapter-seo/gsc-requested.json`).replace(/^~/, homedir())

function load(): Requested {
  try { return JSON.parse(readFileSync(statePath, 'utf8')) as Requested } catch { return {} }
}

async function main() {
  const mark = process.argv.indexOf('--mark')
  if (mark >= 0) {
    const state = load()
    const urls = process.argv.slice(mark + 1).filter((u) => u.startsWith(SITE))
    for (const u of urls) state[u] = new Date().toISOString()
    mkdirSync(dirname(statePath), { recursive: true })
    writeFileSync(statePath, JSON.stringify(state, null, 2))
    console.log(JSON.stringify({ marked: urls.length, total: Object.keys(state).length }))
    return
  }
  const get = async (path: string) => {
    const res = await fetch(`${SITE}${path}`, { headers: { 'User-Agent': 'NextChapter-DailyIndexList/1.0' }, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`${path} returned ${res.status}`)
    return res.text()
  }
  // The layoff list needs the main sitemap; without the other two the day still runs, on layoff pages.
  const optional = (path: string) => get(path).catch((e: Error) => { console.error(`Skipped: ${e.message}`); return '' })
  const [main, roles, employers] = await Promise.all([get('/sitemap.xml'), optional('/salaries/sitemap.xml'), optional('/top-employers')])
  const entries = parseSitemapEntries(main)
  const n = Number(arg('--n')) || DAILY_LIST_SIZE
  const list = pickMixedList({ entries, hubs: hubPages([...entries, ...parseSitemapEntries(roles)]), employers: employerLinks(employers) }, load(), n)
  console.log(JSON.stringify({ date: new Date().toISOString().slice(0, 10), size: list.length, list }, null, 2))
}

main().catch((e) => { console.error(e); process.exit(1) })
