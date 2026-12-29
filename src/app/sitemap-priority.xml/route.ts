import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo/facts'
import mainSitemap from '../sitemap'
import salariesSitemap from '../salaries/sitemap'
import placesSitemap from '../places/sitemap'
import { GET as layoffsSitemap } from '../layoffs/sitemap.xml/route'

// Our strongest evergreen pages in one sitemap, listed first in the sitemap index (owner approved 2026-12-28 after the
// 2026-12-19 coverage read, docs/seo/coverage-2026-12-19.md): the main hubs and reports, the job-title and role × city pages,
// the state and county pages, and every recent company layoff page. Google's Indexing API takes job postings only, so the
// sitemap is how these pages are put first. Nothing is removed from any other sitemap.
//
// No new database reads: each part is the list its own sitemap already builds and keeps in the shared data cache.
export const dynamic = 'force-dynamic'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const iso = (d: MetadataRoute.Sitemap[number]['lastModified']) => (d ? new Date(d).toISOString() : null)

type Entry = { loc: string; lastmod: string | null }

async function layoffEntries(): Promise<Entry[]> {
  const xml = await (await layoffsSitemap()).text()
  return [...xml.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map((m) => ({ loc: m[1].replace(/&amp;/g, '&'), lastmod: m[2] }))
}

const pick = (list: MetadataRoute.Sitemap, min: number): Entry[] =>
  list.filter((e) => (e.priority ?? 0) >= min).map((e) => ({ loc: e.url, lastmod: iso(e.lastModified) }))

async function priorityEntries(): Promise<Entry[]> {
  const [main, titles, places, layoffs] = await Promise.all([
    // Priority 0.6 and up, plus the state COBRA vs ACA and unemployment guides (0.5 in the main sitemap; searched by state).
    mainSitemap().then((l) => [...pick(l, 0.6), ...pick(l.filter((e) => /\/(resources\/cobra-aca|unemployment-benefits)\//.test(e.url)), 0)]).catch(() => []),
    salariesSitemap().then((l) => pick(l, 0)).catch(() => []),
    placesSitemap().then((l) => pick(l, 0.5)).catch(() => []),
    layoffEntries().catch(() => []),
  ])
  const seen = new Set<string>()
  const out: Entry[] = []
  for (const e of [...main, ...titles, ...layoffs, ...places]) {
    if (!e.loc.startsWith(SITE_URL) || seen.has(e.loc)) continue
    seen.add(e.loc)
    out.push(e)
  }
  return out.slice(0, 50_000)
}

export async function GET() {
  const urls = await priorityEntries()
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n') +
    '\n</urlset>\n'
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' } })
}
