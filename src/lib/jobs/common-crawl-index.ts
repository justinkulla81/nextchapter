// Reading Common Crawl's public URL index (2026-12-20), for employer discovery (src/lib/jobs/board-discovery.ts). Each monthly crawl
// publishes cluster.idx, a sorted list of index blocks (first key, file, byte offset, length); a block is one gzip member of a cdx file
// whose lines are "<SURT key> <timestamp> <json>". A binary search of cluster.idx by byte range finds the few blocks for a key prefix,
// and those blocks are read by range from data.commoncrawl.org. No app imports, so it runs and tests on its own.
import { gunzipSync } from 'node:zlib'

export const CC_USER_AGENT = 'NextChapterResearch/1.0 (+https://launchyournextchapter.com/reports)'

export type BoardSystem =
  | 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'workday'
  | 'recruitee' | 'bamboohr' | 'breezy' | 'teamtailor' | 'rippling' | 'paylocity' | 'dayforce'

/** An employer's board on its own subdomain of the system's host ("acme.bamboohr.com"): the subdomain, unless it is the system's own. */
const SYSTEM_SUBDOMAINS = /^(www|api|app|help|support|blog|status|careers|jobs|marketing|static|cdn|assets|mail|go|info|partners|developers?|docs|community|my|login|secure|demo|jobs-api)$/i
function subdomainOf(host: string): (url: string) => string | null {
  const re = new RegExp(`^https?://([a-z0-9-]+)\\.${host.replace(/\./g, '\\.')}(?:[:/?#]|$)`, 'i')
  return (u) => {
    const m = re.exec(u)
    return m && !SYSTEM_SUBDOMAINS.test(m[1]) ? m[1].toLowerCase() : null
  }
}

export const CC_DATA = 'https://data.commoncrawl.org/cc-index/collections'
export const CC_COLLINFO = 'https://index.commoncrawl.org/collinfo.json'

/**
 * Each system's index keys (SURT form: the host reversed, "io,greenhouse,job-boards)/<path>") and how a captured url names the
 * employer's board. Keys are lower case, except a Workday site name, which Workday matches as written.
 */
export const DISCOVERY: Record<BoardSystem, { prefixes: string[]; key: (url: string) => string | null }> = {
  greenhouse: {
    prefixes: ['io,greenhouse,boards)/', 'io,greenhouse,job-boards)/'],
    key: (u) => {
      const f = /[?&]for=([a-z0-9_-]+)/i.exec(u)
      if (f) return f[1].toLowerCase()
      const m = /greenhouse\.io\/([a-z0-9_-]+)/i.exec(u)
      return m && !/^(embed|v1|robots|favicon|sitemap)$/i.test(m[1]) ? m[1].toLowerCase() : null
    },
  },
  lever: {
    prefixes: ['co,lever,jobs)/'],
    key: (u) => {
      const m = /jobs\.lever\.co\/([a-z0-9_.-]+)/i.exec(u)
      return m && !/\.(txt|ico|png|js|css|xml)$/i.test(m[1]) ? m[1].toLowerCase() : null
    },
  },
  ashby: {
    prefixes: ['com,ashbyhq,jobs)/'],
    key: (u) => {
      const m = /jobs\.ashbyhq\.com\/([^/?#]+)/i.exec(u)
      if (!m) return null
      let s: string
      try { s = decodeURIComponent(m[1]) } catch { return null }
      return /^(api|robots\.txt|favicon\.ico|sitemap\.xml)$/i.test(s) || s.length > 80 ? null : s.toLowerCase()
    },
  },
  smartrecruiters: {
    prefixes: ['com,smartrecruiters,jobs)/', 'com,smartrecruiters,careers)/'],
    key: (u) => {
      const m = /smartrecruiters\.com\/([A-Za-z0-9_-]+)/.exec(u)
      return m && !/^(oneclick-ui|ni|sr-jobs|robots|sitemap|favicon)$/i.test(m[1]) ? m[1].toLowerCase() : null
    },
  },
  workday: {
    prefixes: ['com,myworkdayjobs,'],
    key: (u) => {
      const m = /^https?:\/\/([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/i.exec(u)
      if (!m || /^(wday|robots|favicon|sitemap|job|details)$/i.test(m[3])) return null
      return `${m[1].toLowerCase()}|${m[2].toLowerCase()}|${m[3]}`
    },
  },
  // Added 2026-12-21. Boards found in CC-MAIN-2026-51 alone: Recruitee 692, BambooHR 3,162, Breezy 67, Teamtailor 1,085, Rippling 455,
  // Paylocity 3,341. Not here: UKG (its robots.txt disallows the job search, */JobBoardView), ADP Workforce Now (no robots.txt, the
  // address redirects to a sign-in page), JazzHR and Jobvite (HTML pages only, 70 and 318 boards).
  recruitee: { prefixes: ['com,recruitee,'], key: subdomainOf('recruitee.com') },
  bamboohr: { prefixes: ['com,bamboohr,'], key: subdomainOf('bamboohr.com') },
  breezy: { prefixes: ['hr,breezy,'], key: subdomainOf('breezy.hr') },
  teamtailor: { prefixes: ['com,teamtailor,'], key: subdomainOf('teamtailor.com') },
  rippling: {
    prefixes: ['com,rippling,ats)/'],
    key: (u) => {
      // The locale segment is case-sensitive (en-GB), so a five-letter slug such as "ab-cd" is not taken for one.
      const m = /ats\.rippling\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/.exec(u)
      return m && !/^(api|internal|robots|favicon|sitemap|jobs)$/i.test(m[1]) ? m[1].toLowerCase() : null
    },
  },
  dayforce: {
    // Added 2026-12-30: <client namespace>/<board code> from jobs.dayforcehcm.com/<locale>/<namespace>/<board>/... (1,480 boards in
    // CC-MAIN-2026-51, 4 index blocks; the older usNN candidate-portal hosts gave none). robots.txt there sets no rules.
    prefixes: ['com,dayforcehcm,jobs)/'],
    key: dayforceBoardKey,
  },
  paylocity: {
    // The company's id: recruiting.paylocity.com/Recruiting/Jobs/All/<guid>/<name>.
    prefixes: ['com,paylocity,recruiting)/'],
    key: (u) => /\/recruiting\/jobs\/all\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(u)?.[1].toLowerCase() ?? null,
  },
}

/** A Dayforce board's key, `<namespace>/<board code>` in lower case, from one of its addresses; null for other addresses. */
export function dayforceBoardKey(u: string): string | null {
  const m = /^https?:\/\/jobs\.dayforcehcm\.com\/[a-z]{2}-[A-Za-z]{2}\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/.exec(u)
    ?? /^https?:\/\/us\d+\.dayforcehcm\.com\/CandidatePortal\/[a-z]{2}-[A-Za-z]{2}\/([A-Za-z0-9_-]+)\/Site\/([A-Za-z0-9_-]+)/i.exec(u)
  if (!m || /^(api|_next|static|jobs)$/i.test(m[1]) || /^(jobs|posting|api)$/i.test(m[2])) return null
  return `${m[1]}/${m[2]}`.toLowerCase()
}

/** One cluster.idx line: the first index key of a block and where that block sits. */
export interface IndexBlock { key: string; file: string; offset: number; length: number }

export function parseClusterLine(line: string): IndexBlock | null {
  const [head, file, offset, length] = line.split('\t')
  if (!head || !file || !offset || !length) return null
  return { key: head.split(' ')[0], file, offset: Number(offset), length: Number(length) }
}

/**
 * The blocks that can hold keys starting with `prefix`, from consecutive cluster.idx lines read from a point at or before the
 * prefix: the last block whose first key sorts before the prefix (the prefix can start inside it), then every block whose first key
 * has the prefix. `done` is true once a line past the prefix was seen.
 */
export function blocksForPrefix(lines: readonly IndexBlock[], prefix: string): { blocks: IndexBlock[]; done: boolean } {
  const blocks: IndexBlock[] = []
  let before: IndexBlock | null = null
  for (const b of lines) {
    if (b.key < prefix) { before = b; continue }
    if (before) { blocks.push(before); before = null }
    if (!b.key.startsWith(prefix)) return { blocks, done: true }
    blocks.push(b)
  }
  return { blocks: before ? [...blocks, before] : blocks, done: false }
}

/** The board keys in one decompressed index block, for one system and prefix. */
export function keysInBlock(text: string, system: BoardSystem, prefix: string): string[] {
  const out: string[] = []
  for (const line of text.split('\n')) {
    if (!line.startsWith(prefix)) continue
    const j = line.indexOf('{')
    if (j < 0) continue
    let o: { url?: string; status?: string }
    try { o = JSON.parse(line.slice(j)) } catch { continue }
    // Any status: a page that errored still names its board (Common Crawl holds most Lever pages as errors), and every board is checked
    // through its own job API before anything is read from it.
    if (!o.url) continue
    const k = DISCOVERY[system].key(o.url)
    if (k) out.push(k)
  }
  return out
}


export async function range(url: string, start: number, end: number): Promise<Buffer> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': CC_USER_AGENT, Range: `bytes=${start}-${end}` }, signal: AbortSignal.timeout(60_000) })
      if (r.ok) return Buffer.from(await r.arrayBuffer())
    } catch {
      // retried
    }
    await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)))
  }
  throw new Error(`Common Crawl range read failed: ${url} @${start}`)
}

export async function sizeOf(url: string): Promise<number> {
  const r = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': CC_USER_AGENT }, signal: AbortSignal.timeout(30_000) })
  const n = Number(r.headers.get('content-length'))
  if (!r.ok || !n) throw new Error(`Common Crawl index missing: ${url}`)
  return n
}

/** The first full cluster.idx line at or after byte `pos`. */
async function lineAfter(idx: string, pos: number, total: number): Promise<IndexBlock | null> {
  const text = (await range(idx, pos, Math.min(total - 1, pos + 8191))).toString('utf8')
  const lines = text.split('\n')
  return parseClusterLine(pos === 0 ? lines[0] : lines[1] ?? '')
}

/** The index blocks that can hold keys starting with `prefix`: binary search for a point before it, then read forward. */
async function blocksIn(crawl: string, prefix: string, total: number): Promise<IndexBlock[]> {
  const idx = `${CC_DATA}/${crawl}/indexes/cluster.idx`
  let lo = 0
  let hi = total
  while (hi - lo > 65_536) {
    const mid = Math.floor((lo + hi) / 2)
    const line = await lineAfter(idx, mid, total)
    if (line && line.key < prefix) lo = mid
    else hi = mid
  }
  const lines: IndexBlock[] = []
  let pos = lo
  let carry = ''
  let first = lo > 0
  for (let guard = 0; guard < 64 && pos < total; guard++) {
    const end = Math.min(total - 1, pos + 262_143)
    const parts = (carry + (await range(idx, pos, end)).toString('utf8')).split('\n')
    carry = end >= total - 1 ? '' : parts.pop() ?? ''
    if (first) { parts.shift(); first = false }
    for (const l of parts) { const b = parseClusterLine(l); if (b) lines.push(b) }
    const last = lines[lines.length - 1]
    if (last && last.key >= prefix && !last.key.startsWith(prefix)) break
    pos = end + 1
  }
  return blocksForPrefix(lines, prefix).blocks
}

export async function harvestCrawl(crawl: string, res: { blocksRead: number; mbRead: number }): Promise<Map<string, { system: BoardSystem; key: string }>> {
  const total = await sizeOf(`${CC_DATA}/${crawl}/indexes/cluster.idx`)
  const out = new Map<string, { system: BoardSystem; key: string }>()
  for (const [system, def] of Object.entries(DISCOVERY) as [BoardSystem, (typeof DISCOVERY)[BoardSystem]][]) {
    for (const prefix of def.prefixes) {
      for (const b of await blocksIn(crawl, prefix, total)) {
        const gz = await range(`${CC_DATA}/${crawl}/indexes/${b.file}`, b.offset, b.offset + b.length - 1)
        res.blocksRead += 1
        res.mbRead += gz.length / 1e6
        for (const key of keysInBlock(gunzipSync(gz).toString('utf8'), system, prefix)) out.set(`${system}:${key}`, { system, key })
      }
    }
  }
  return out
}

