import 'server-only'
import { parseJobPostingLd, USER_AGENT } from '@/lib/jobs/gov-feed-core'
import { isRelevantTitle, parseSitemap } from '@/lib/jobs/gov-titles'
import { runSitemapFeed, type SitemapFeedResult } from '@/lib/jobs/gov-sitemap-feed'

// Government jobs from NEOGOV (governmentjobs.com), nationwide, kept current weekly.
//
// The site publishes every open job in /sitemap.xml (~41,000 URLs: id and title slug) and each job page carries
// schema.org JobPosting data. See runSitemapFeed for what a run does.
//
// robots.txt allows only named search engines; the owner chose to crawl anyway (2026-11-13). The crawler identifies
// itself, fetches a few pages at a time and stops at a time budget, so a run is bounded and the next run continues.

const SITEMAP_URL = 'https://www.governmentjobs.com/sitemap.xml'
const JOB_URL_PREFIX = 'https://www.governmentjobs.com/jobs/'

export { isRelevantTitle, parseSitemap }

/** Kept for the tests and callers that read a NEOGOV page. */
export const parseJobPage = parseJobPostingLd

export async function runNeogovFeed(): Promise<SitemapFeedResult & { sitemapRead: string }> {
  let sitemapRead = 'not read'
  const result = await runSitemapFeed({
    addedBy: 'neogov_feed',
    sourceName: 'NEOGOV',
    urlPrefix: JOB_URL_PREFIX,
    titleOk: isRelevantTitle,
    minJobs: 20_000, // a short or broken sitemap must not archive real postings
    maxNewPerRun: 1500,
    timeBudgetMs: 100_000,
    loadJobs: async () => {
      const read = await readSitemap()
      sitemapRead = read.why
      return read.xml ? parseSitemap(read.xml) : []
    },
  })
  return { ...result, sitemapRead }
}

/**
 * The sitemap and, when it cannot be read, why. Since at least 2026-11-24 every weekly run ended after ~10.5 s with no jobs
 * (0 open NEOGOV rows on 2026-12-19) though the sitemap reads in about a second from elsewhere; the result now says why.
 */
async function readSitemap(): Promise<{ xml: string | null; why: string }> {
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)
  try {
    const res = await fetch(SITEMAP_URL, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: 'application/xml,text/xml,*/*' } })
    const body = await res.text()
    const ms = Date.now() - started
    if (!res.ok) return { xml: null, why: `HTTP ${res.status} after ${ms} ms: ${body.slice(0, 120).replace(/\s+/g, ' ')}` }
    return { xml: body, why: `ok: ${body.length} bytes in ${ms} ms` }
  } catch (err) {
    return { xml: null, why: `failed after ${Date.now() - started} ms: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}` }
  } finally {
    clearTimeout(timer)
  }
}
