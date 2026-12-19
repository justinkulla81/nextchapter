import type { MetadataRoute } from 'next'
import { PORTAL_APP_SUBROUTES } from '@/lib/supabase/portal'
import { pausedPrefixes } from '@/lib/paused-pages'

const siteUrl = 'https://launchyournextchapter.com'

// Crawlers that only gather training data. Disallowed below, and never listed in the welcome group.
// ClaudeBot, anthropic-ai, meta-externalagent, Applebot-Extended and cohere-ai added 2026-12-17 (owner decision): ~15k requests a day
// between them, no visitors. Google-Extended stays welcome: it also governs grounding in Gemini apps, which can send a visitor.
const TRAINING_ONLY_CRAWLERS = ['GPTBot', 'CCBot', 'Amazonbot', 'Bytespider', 'ClaudeBot', 'anthropic-ai', 'meta-externalagent', 'Applebot-Extended', 'cohere-ai'] as const

// Private/app routes: gated behind auth, personalized, or technical
// redirect handlers — nothing there is useful to index and most would just
// show a login wall to a crawler. `/ref/` (trailing slash, not bare `/ref`)
// so this doesn't prefix-match the public, sitemap-listed `/refer` page.
// `/support/coach`, `/support/admin` added after a GSC "Page with
// redirect" report traced to Googlebot crawling /talent/login — see
// src/lib/supabase/middleware.ts's publicExceptions comment for the root
// cause; this list is defense-in-depth so none of these portals are ever
// attempted by a crawler in the first place. `/noexperience/employers` is
// the same class of authenticated portal (NEN's employer side) — added
// proactively rather than waiting for the same GSC report to happen twice.
// `/talent` is now a PUBLIC marketing page (see PORTAL_APP_SUBROUTES) —
// only its real app subroutes belong here, not the bare portal path, or
// the actual marketing page gets deindexed too.
const disallow = [
  '/dashboard',
  '/onboarding',
  ...PORTAL_APP_SUBROUTES.talent!,
  '/support/coach',
  '/support/admin',
  '/noexperience/employers',
  '/api',
  '/embed/',
  '/ref/',
  '/auth/callback',
  '/auth/magic-link',
]

export default function robots(): MetadataRoute.Robots {
  // While the heavy pages are paused (see src/proxy.ts), tell crawlers not to ask for them.
  const paused = pausedPrefixes()
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [...disallow, ...paused],
      },
      // Explicitly welcome AI answer-engine / assistant crawlers — several
      // of these are conservative and skip sites that don't explicitly
      // allow them, even under a generic "*" rule.
      {
        userAgent: [...new Set([
          'ChatGPT-User',
          'OAI-SearchBot',
          'Google-Extended',
          'Claude-SearchBot',
          'Claude-User',
          'Claude-Web',
          'PerplexityBot',
          'Perplexity-User',
          'meta-externalfetcher',
          'Bingbot',
          // Search and assistant fetchers named in each vendor's crawler docs.
          'OAI-SearchBot',
          'Claude-SearchBot',
          'Claude-User',
          'Perplexity-User',
          'Applebot',
          'DuckAssistBot',
          'MistralAI-User',
          'meta-externalfetcher',
          'Bingbot',
          // Brave Search's crawler; its index also feeds several assistants.
          'Bravebot',
        ])],
        allow: '/',
        disallow: [...disallow, ...paused],
      },
      // Training-only crawlers are kept out (owner decision, 2026-11-29). From Oct 29 they read 100k+ pages a day (GPTBot alone
      // ~230k job-page hits a week), nearly all uncached long-tail pages, and drove the Vercel bill (ISR writes 43.9M vs 1.0M the
      // cycle before). They never send a visitor: answer and search fetchers (OAI-SearchBot, ChatGPT-User, Claude-SearchBot,
      // PerplexityBot, ...) stay welcome above, and the Vercel firewall rate-limits all AI crawlers.
      { userAgent: [...TRAINING_ONLY_CRAWLERS], disallow: '/' },
    ],
    // The index lists /sitemap.xml and the job sitemaps (/jobs/sitemap/N.xml).
    // The layoff news sitemap (recent layoff pages, Google News format). It was in neither this list nor the sitemap index, so Google
    // had no way to find it (2026-11-15).
    sitemap: [`${siteUrl}/sitemap-index.xml`, `${siteUrl}/sitemap.xml`, `${siteUrl}/layoffs/news-sitemap.xml`],
  }
}
