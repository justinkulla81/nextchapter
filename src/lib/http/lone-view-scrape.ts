import { Prisma } from '@prisma/client'

// A scraper spread over home-internet addresses: each address loads one page and nothing else, with no referrer, on the same
// Windows Chrome string. It began on job pages (/jobs/<id>, 2026-11-19: ~440 addresses a day, around the clock, 45% outside the
// US). On 2026-12-05/06 it followed the "Get my plan" link on every public page (/onboarding/desire?from=top_<page>&goal=...)
// from ~1,900 addresses a day, 60% outside the US, and it also lands on employer, layoff, ranking and sign-in pages. A user agent
// or IP cannot tell it apart, so the visit as a whole is the signal, on any page: one view, nothing else from the address within
// 30 minutes, no referrer, no account, Windows Chrome. The homepage is exempt (people type the domain). A real person who opens
// one deep page from a pasted link on Windows Chrome and leaves fits too; that is the cost, and anyone who views a second page,
// clicks, came from a search engine or another site, or is signed in still counts.

const WINDOWS_CHROME = /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\) .*Chrome\//
/** The homepage, with or without a query string: a person types it, so a lone view of it is not the scraper's signal. */
const HOMEPAGE = /^\/(\?|$)/
/** Seconds either side of the view in which any other event from the address means a person kept going. */
export const LONE_VIEW_WINDOW_SECS = 30 * 60

/** The visit's shape alone (one view of one page), for code that already grouped an address's day. */
export function isLoneViewScrapeVisit(v: { views: number; firstPath: string | null; userAgent: string | null; referrer: string | null; hasAccount: boolean }): boolean {
  return v.views === 1 && !v.hasAccount && !v.referrer && !!v.firstPath && !HOMEPAGE.test(v.firstPath) && !!v.userAgent && WINDOWS_CHROME.test(v.userAgent)
}

/**
 * Row filter on "HomepageVisitEvent": true unless the row is the scraper's lone page view. The cheap column tests come first;
 * the EXISTS (on the ip, createdAt index) runs only for rows that pass them.
 */
export const notLoneViewScrapeSql = Prisma.sql`NOT (
  "eventType" = 'PAGE_VIEW' AND "candidateId" IS NULL AND COALESCE("referrer", '') = ''
  AND "path" IS NOT NULL AND "path" !~ '^/(\\?|$)'
  AND "userAgent" ~ '^Mozilla/5\\.0 \\(Windows NT 10\\.0; Win64; x64\\) .*Chrome/'
  AND "ip" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "HomepageVisitEvent" o WHERE o."ip" = "HomepageVisitEvent"."ip" AND o."id" <> "HomepageVisitEvent"."id"
    AND o."createdAt" BETWEEN "HomepageVisitEvent"."createdAt" - make_interval(secs => ${LONE_VIEW_WINDOW_SECS})
                          AND "HomepageVisitEvent"."createdAt" + make_interval(secs => ${LONE_VIEW_WINDOW_SECS})))`
