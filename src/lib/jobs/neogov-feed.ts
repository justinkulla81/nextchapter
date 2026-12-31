import { parseJobPostingLd } from '@/lib/jobs/gov-feed-core'
import { isRelevantTitle, parseSitemap } from '@/lib/jobs/gov-titles'

// Government jobs from NEOGOV (governmentjobs.com), nationwide.
//
// The site publishes its open jobs in /sitemap.xml (~40,000 URLs: id and title slug) and each job page carries schema.org JobPosting
// data. governmentjobs.com stopped answering this app's servers in late 2026 (every weekly run on Vercel ended after ~10.5 s with
// "fetch failed"), so since 2026-12-31 a GitHub runner reads the sitemap and the job pages for us: the NEOGOV relay
// (scripts/neogov-relay/run.mjs), filed by neogov-national-relay.ts. No database access here.
//
// robots.txt allows only named search engines; the owner chose to crawl anyway (2026-11-13). The crawler identifies itself and reads
// one page a second.

export const NEOGOV_SITEMAP_URL = 'https://www.governmentjobs.com/sitemap.xml'
export const NEOGOV_NATIONAL_ADDED_BY = 'neogov_feed'

export { isRelevantTitle, parseSitemap }

/** Kept for the tests and callers that read a NEOGOV page. */
export const parseJobPage = parseJobPostingLd
