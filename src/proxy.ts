import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { crawlerSampleWeight, matchAiCrawler } from '@/lib/http/ai-crawlers'
import { stripTrailingPunctuation } from '@/lib/http/trailing-punctuation'
import { completeTruncatedTopLevel } from '@/lib/http/truncated-top-level'
import { orgPortalPathOnMainSite } from '@/lib/http/org-portal-path'
import { updateSession } from '@/lib/supabase/middleware'
import { PROTECTED_APP_PATH_PREFIXES, pathStartsWith } from '@/lib/supabase/portal'
import { APP_TOP_LEVEL, PORTAL_ROOT_PAGES } from '@/lib/app-top-level'
import { CANDIDATE_ORG_PAGES, HOSTS, LEGACY_EMPLOYER_HOST_PREFIX, appPathFor, confirmsOnCandidateHost, cookieForAppPath, hostForAppPath, portalHostFor, portalHostOn, portalOrigin, publicPathFor, type PortalHost } from '@/lib/portal-hosts'
import { CUSTOMER_SUBDOMAINS_ON, customerSlugForHost } from '@/lib/organizations/front-door'
import { pausedPrefixes } from '@/lib/paused-pages'
import { HOME_AB_COOKIE, HOME_AB_MAX_AGE_SECONDS, HOME_AB_VARIANT_PATH, decideHomeVariant } from '@/lib/home-ab'
import { portalJobPath } from '@/lib/jobs/portal-job-redirect'
import { markerDomain, memberStatus, MEMBER_MARKER_COOKIE, MEMBER_MARKER_MAX_AGE_SECONDS } from '@/lib/auth/member-marker'
import { FIT_JOB_COOKIE, FIT_JOB_MAX_AGE_SECONDS, fitJobFromSearch } from '@/lib/jobs/fit-job-cookie'
import { SERVER_COOKIES_SECURE } from '@/lib/supabase/cookie-options'
import { MAIN_SITE_SEGMENTS, ORG_SUBDOMAINS_ON, mainOrigin, orgKindForHost, orgOrigin } from '@/lib/org-hosts'
import { bareHost, isBoardHost } from '@/lib/regions/board-domain'

export const ADMIN_HOST = 'admin.launchyournextchapter.com'
const MAIN_HOSTS = new Set(['launchyournextchapter.com', 'www.launchyournextchapter.com'])

// Isolates the admin portal on its own subdomain so its session cookie never
// shares a cookie jar with the candidate-facing site. Neither Supabase
// adapter in this app sets an explicit cookie Domain, so cookies already
// default to host-only scoping — serving admin from a distinct hostname is
// enough for real isolation on its own, no cookie changes needed.
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const host = request.headers.get('host') ?? ''
  const { pathname } = request.nextUrl

  // An organization's job board on its own address (jobs.liveinlou.com; src/lib/regions/board-domain.ts): "/" is the board, in the
  // organization's branding; any other page address goes back to "/". Assets, API routes and analytics pass through. Every host that
  // is ours is excluded by isBoardHost, so nothing changes for the main site, the portals or the customer subdomains.
  if (isBoardHost(host)) {
    if (/^\/(_next|api|ingest|monitoring)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname)) return NextResponse.next()
    if (pathname !== '/') {
      const url = request.nextUrl.clone()
      url.pathname = '/'
      url.search = ''
      return NextResponse.redirect(url, 307)
    }
    const url = request.nextUrl.clone()
    url.pathname = `/org-board/${encodeURIComponent(bareHost(host))}`
    return NextResponse.rewrite(url, { headers: { 'Vercel-CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=86400' } })
  }

  // AI visibility: note which named AI crawlers read which pages (src/lib/http/ai-crawlers.ts). Fire and forget, main
  // site only, and never on the tracking route itself.
  if (request.method === 'GET' && MAIN_HOSTS.has(host) && !pathname.startsWith('/api/') && process.env.CRON_SECRET) {
    const crawler = matchAiCrawler(request.headers.get('user-agent'))
    // Sampled: search and training crawlers 1 in AI_CRAWLER_SAMPLE, each logged hit standing for that many.
    const weight = crawler ? crawlerSampleWeight(crawler, Math.random()) : 0
    if (crawler && weight > 0) {
      event.waitUntil(
        fetch(`${request.nextUrl.origin}/api/track/ai-crawler`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.CRON_SECRET}` },
          body: JSON.stringify({ bot: crawler.bot, path: pathname, weight }),
        }).catch(() => {}),
      )
    }
  }

  // Emergency brake for the heavy public SEO pages (2026-10-26). Their big aggregate queries exhausted the database
  // connection pool and made /jobs time out. With PAUSE_HEAVY_PAGES=1 they answer 503 + Retry-After instantly and never
  // touch the database, so crawlers back off. Remove the env var and redeploy to switch them back on.
  if (MAIN_HOSTS.has(host) && pausedPrefixes().some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    return new NextResponse('These pages are temporarily unavailable. Please try again later.', {
      status: 503,
      headers: { 'Retry-After': '86400', 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }

  // /Employers, /Jobs and the like (typed or bookmarked with a capital) 404 because route folders are lowercase. Only the
  // first segment is lowercased, and only when the lowercase form is a real top-level route, so case-sensitive tokens
  // deeper in a path (/ref/<token>) are never touched.
  if (MAIN_HOSTS.has(host) && (request.method === 'GET' || request.method === 'HEAD')) {
    const first = pathname.split('/')[1] ?? ''
    if (first && first !== first.toLowerCase() && APP_TOP_LEVEL.has(first.toLowerCase())) {
      const url = request.nextUrl.clone()
      url.pathname = `/${first.toLowerCase()}${pathname.slice(first.length + 1)}`
      return NextResponse.redirect(url, 308)
    }
  }

  // /after-a-layoff. and the like: a link copied out of a sentence with its full stop, comma or closing bracket. No route
  // ends in punctuation, so send it to the address without it (404 alert, 2026-11-05). A top-level address cut off where a
  // line wrapped (/economic-) goes to the one route it starts (src/lib/http/truncated-top-level.ts).
  if (MAIN_HOSTS.has(host) && (request.method === 'GET' || request.method === 'HEAD')) {
    const clean = stripTrailingPunctuation(pathname) ?? completeTruncatedTopLevel(pathname)
    if (clean) {
      const url = request.nextUrl.clone()
      url.pathname = clean
      return NextResponse.redirect(url, 308)
    }
  }

  // A college or workforce portal address (/<slug>/hub/...) typed on the main site: to /i/<slug>/..., which moves to the
  // org's own host (src/lib/http/org-portal-path.ts).
  if (MAIN_HOSTS.has(host) && (request.method === 'GET' || request.method === 'HEAD')) {
    const portalPath = orgPortalPathOnMainSite(pathname)
    if (portalPath) {
      const url = request.nextUrl.clone()
      url.pathname = portalPath
      return NextResponse.redirect(url, 307)
    }
  }

  // A stale bookmark or link to /support/admin/** on the main domain now
  // bounces to the isolated subdomain instead of rendering there directly.
  if (MAIN_HOSTS.has(host) && pathname.startsWith('/support/admin')) {
    const url = request.nextUrl.clone()
    url.protocol = 'https'
    url.hostname = ADMIN_HOST
    url.port = ''
    return NextResponse.redirect(url, 308)
  }

  // The admin subdomain's own root has nothing to render — send it to the
  // actual admin homepage.
  if (host === ADMIN_HOST && pathname === '/') {
    const url = request.nextUrl.clone()
    url.pathname = '/support/admin'
    return NextResponse.redirect(url, 308)
  }

  // <slug>.<site> is a customer's front door (src/lib/organizations/front-door.ts).
  if (CUSTOMER_SUBDOMAINS_ON) {
    const customer = customerSlugForHost(host)
    if (customer && !/^\/(_next|api|auth|ingest)(\/|$)/.test(pathname) && !/\.[a-z0-9]+$/i.test(pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = `/p/${customer}`
      return NextResponse.rewrite(url)
    }
  }

  if (ORG_SUBDOMAINS_ON) {
    const orgRoute = routeOrgHosts(request, host, pathname)
    if (orgRoute) return orgRoute
  }

  if (host.startsWith(LEGACY_EMPLOYER_HOST_PREFIX) && portalHostOn('employer')) {
    return NextResponse.redirect(`${portalOrigin('employer')}${pathname}${request.nextUrl.search}`, 308)
  }
  const portalHost = portalHostFor(host)
  if (portalHost && portalHostOn(portalHost)) {
    const res = await routePortalHost(request, portalHost, pathname)
    // The member's session lives on this host only; leave a marker the main site can read (src/lib/auth/member-marker.ts).
    return portalHost === 'candidate' ? markMember(res, request) : res
  }
  if (!portalHost && !orgKindForHost(host) && host !== ADMIN_HOST) {
    // Main site: a signed-in member on a public job page or the public job search goes to the same thing in the portal (src/lib/jobs/portal-job-redirect.ts).
    if ((request.method === 'GET' || request.method === 'HEAD') && request.nextUrl.searchParams.get('stay') !== '1') {
      const { session, marker } = memberStatus(request.cookies.getAll())
      const inPortal = portalJobPath(pathname, session || marker, request.nextUrl.search)
      if (inPortal) {
        // Straight to the candidate host when it is on (no stop at the main site's own /dashboard redirect).
        const host = hostForAppPath(inPortal.split('?')[0])
        return markMember(NextResponse.redirect(host ? `${portalOrigin(host)}${inPortal}` : new URL(inPortal, request.url), 307), request)
      }
    }
    // A new member's confirmation link: on to the candidate host, before the token is used, so the session is made there.
    if (confirmsOnCandidateHost(pathname, request.nextUrl.searchParams)) {
      return NextResponse.redirect(`${portalOrigin('candidate')}${pathname}${request.nextUrl.search}`, 307)
    }
    // Main site: a portal that has its own host now lives there.
    const moved = hostForAppPath(pathname)
    if (moved) return rememberFitJob(NextResponse.redirect(`${portalOrigin(moved)}${publicPathFor(moved, pathname)}${request.nextUrl.search}`, 307), request, pathname)
    // The employer portal's own addresses typed on the main site (no page there).
    if (portalHostOn('employer') && /^\/(hiring|growth|learning)(\/|$)/.test(pathname)) {
      return NextResponse.redirect(`${portalOrigin('employer')}${pathname}${request.nextUrl.search}`, 307)
    }
  }

  // (localhost too, so the test can be tried on a dev server; production never receives that host.)
  if ((MAIN_HOSTS.has(host) || /^localhost(:\d+)?$/.test(host)) && pathname === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
    return serveHomepageTest(request)
  }

  return markMember(await updateSession(request), request)
}

// "Check my fit" from a public job page lands on the main site's /onboarding/desire, which moves to the candidate host: keep the job on the
// whole site's domain, so a duplicate-account stop later in onboarding can log the member back into it (src/lib/jobs/fit-job-cookie.ts).
function rememberFitJob(response: NextResponse, request: NextRequest, pathname: string): NextResponse {
  const job = pathname === '/onboarding/desire' ? fitJobFromSearch(request.nextUrl.search) : null
  if (job) response.cookies.set(FIT_JOB_COOKIE, job, { domain: markerDomain(process.env.NEXT_PUBLIC_APP_URL), path: '/', maxAge: FIT_JOB_MAX_AGE_SECONDS, sameSite: 'lax', secure: SERVER_COOKIES_SECURE, httpOnly: true })
  return response
}

// A member's browser gets the marker once their session is seen (not for partner portal sessions, not when it is already set).
function markMember(response: NextResponse, request: NextRequest): NextResponse {
  const { session, marker } = memberStatus(request.cookies.getAll())
  if (session && !marker) {
    response.cookies.set(MEMBER_MARKER_COOKIE, '1', {
      domain: markerDomain(process.env.NEXT_PUBLIC_APP_URL),
      path: '/',
      maxAge: MEMBER_MARKER_MAX_AGE_SECONDS,
      sameSite: 'lax',
      secure: SERVER_COOKIES_SECURE,
      httpOnly: true,
    })
  }
  return response
}

// The homepage test (src/lib/home-ab.ts): which cached homepage this visitor gets at "/". The variant is a rewrite, so the
// address and the cache stay as they are. Anyone who is not clearly a signed-out person's browser gets the control, untouched.
async function serveHomepageTest(request: NextRequest): Promise<NextResponse> {
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'))
  const { variant, assign } = decideHomeVariant({
    cookie: request.cookies.get(HOME_AB_COOKIE)?.value,
    userAgent: request.headers.get('user-agent'),
    hasSession,
    random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
  })
  let response: NextResponse
  if (variant === 'b') {
    const url = request.nextUrl.clone()
    url.pathname = HOME_AB_VARIANT_PATH
    response = await updateSession(request, { rewriteTo: url })
  } else {
    response = await updateSession(request)
  }
  if (assign) {
    response.cookies.set(HOME_AB_COOKIE, variant, { path: '/', maxAge: HOME_AB_MAX_AGE_SECONDS, sameSite: 'lax', secure: SERVER_COOKIES_SECURE, httpOnly: true })
  }
  return response
}

// College and workforce portals on their own hosts (src/lib/org-hosts.ts).
/** Demo pages that live on the main site (src/app/demo/<name>), not on the workforce host. */
const MAIN_SITE_DEMOS: ReadonlySet<string> = new Set(['/demo/louisville-talent'])

function routeOrgHosts(request: NextRequest, host: string, pathname: string): Promise<NextResponse> | NextResponse | null {
  const kind = orgKindForHost(host)
  const search = request.nextUrl.search

  if (!kind) {
    // Main site: the old portal addresses move to their own host.
    const m = pathname.match(/^\/(workforce|highered)(\/.*)?$/)
    if (m) return NextResponse.redirect(`${orgOrigin(m[1] as 'workforce' | 'highered')}${m[2] ?? '/'}${search}`, 308)
    // /demo on the main site has no page of its own (404 alerts 2026-11-19): it is the workforce demo, like /demo/workforce.
    // Any other /demo/<name> (a typed guess) lands on the same page rather than a 404: the demo picker, where a prospect builds or
    // opens their region's demo. The main site's own demo pages (MAIN_SITE_DEMOS) are served here: /demo/louisville-talent was a 404
    // on 2026-12-19 only because it was not deployed yet, and the redirect then sent the shipped page away too (2026-12-20).
    if (MAIN_SITE_DEMOS.has(pathname)) return null
    if (pathname === '/demo' || pathname.startsWith('/demo/')) return NextResponse.redirect(`${orgOrigin('workforce')}/demo${search}`, 308)
    return null // /i/<slug>/... moves in its layout, which knows the org's kind
  }

  // On a portal host.
  if (pathname === '/') return NextResponse.redirect(new URL('/login', request.url), 307)
  const passthrough = /^\/(_next|api|auth|ingest|i)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname)
  if (passthrough) return updateSession(request, { portal: 'org' })
  const rewrite = (to: string) => {
    const url = request.nextUrl.clone()
    url.pathname = to
    return updateSession(request, { portal: 'org', rewriteTo: url })
  }
  // Main-site app pages (the dashboard, other portals) belong on the main host.
  if (['/onboarding', ...PROTECTED_APP_PATH_PREFIXES].some((p) => pathStartsWith(pathname, p))) return NextResponse.redirect(`${mainOrigin()}${pathname}${search}`, 307)
  if (pathname === '/login') return rewrite('/i/login')
  if (pathname === '/demo' && kind === 'workforce') return rewrite('/demo/workforce')
  // /<slug>/<segment>: job-seeker pages (join, sign-up, unsubscribe) live on
  // the main site; everything else is the portal app.
  const segment = pathname.split('/')[2]
  if (segment && MAIN_SITE_SEGMENTS.has(segment)) return NextResponse.redirect(`${mainOrigin()}/i${pathname}${search}`, 308)
  return rewrite(`/i${pathname}`)
}

export const config = {
  // The proxy runs before the CDN cache, so every request it matches is a billed function run even when the page itself is
  // served from cache (24.5M runs against 20.5M requests, Dec 3-17 2026). The public page families below (SKIP) are left out
  // when the visitor needs nothing from it: on the main site, no sign-in or member cookie (session refresh, the member's
  // redirect to the portal), not a named AI crawler (the crawler log) and a clean lowercase address (the capital-letter and
  // trailing-punctuation fixes). Anything else, and every other host, still runs it. Families the PAUSE_HEAVY_PAGES brake covers
  // (places, industries, functions, topics, conferences, associations) are not in SKIP, so the brake still works.
  // Next reads this object at build time, so the patterns are written out; src/test/proxy-matcher.test.ts keeps them in step
  // with src/lib/http/ai-crawlers.ts and checks who runs the proxy.
  matcher: [
    // Static assets and public text/data files never need a session refresh
    // (sitemap.xml, robots.txt, llms.txt, ads/verification .txt, feed.xml,
    // guide PDFs, fonts). None of them sit behind auth. SKIP addresses are matched by the entries after this one.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|pdf|xml|txt|json|woff2|zip)$|(?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9]/?$).*)',
    // SKIP with a member's session or marker cookie (sb-*-auth-token, nc_member).
    { source: '/:path((?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9])', has: [{ type: 'header', key: 'cookie', value: '.*(?:sb-[^=;]*auth-token|nc_member)[^=;]*=.*' }] },
    // SKIP read by a named AI crawler (matchAiCrawler), case-insensitive.
    { source: '/:path((?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9])', has: [{ type: 'header', key: 'user-agent', value: '.*(?:[gG][pP][tT][bB][oO][tT]|[oO][aA][iI]-[sS][eE][aA][rR][cC][hH][bB][oO][tT]|[cC][hH][aA][tT][gG][pP][tT]-[uU][sS][eE][rR]|[cC][lL][aA][uU][dD][eE][bB][oO][tT]|[cC][lL][aA][uU][dD][eE]-[sS][eE][aA][rR][cC][hH][bB][oO][tT]|[cC][lL][aA][uU][dD][eE]-[uU][sS][eE][rR]|[aA][nN][tT][hH][rR][oO][pP][iI][cC]-[aA][iI]|[pP][eE][rR][pP][lL][eE][xX][iI][tT][yY][bB][oO][tT]|[pP][eE][rR][pP][lL][eE][xX][iI][tT][yY]-[uU][sS][eE][rR]|[gG][oO][oO][gG][lL][eE]-[eE][xX][tT][eE][nN][dD][eE][dD]|[gG][oO][oO][gG][lL][eE]-[nN][oO][tT][eE][bB][oO][oO][kK][lL][mM]|[mM][eE][tT][aA]-[eE][xX][tT][eE][rR][nN][aA][lL][aA][gG][eE][nN][tT]|[mM][eE][tT][aA]-[eE][xX][tT][eE][rR][nN][aA][lL][fF][eE][tT][cC][hH][eE][rR]|[mM][iI][sS][tT][rR][aA][lL][aA][iI]-[uU][sS][eE][rR]|[dD][uU][cC][kK][aA][sS][sS][iI][sS][tT][bB][oO][tT]|[aA][pP][pP][lL][eE][bB][oO][tT]-[eE][xX][tT][eE][nN][dD][eE][dD]|[aA][mM][aA][zZ][oO][nN][bB][oO][tT]|[cC][cC][bB][oO][tT]|[bB][yY][tT][eE][sS][pP][iI][dD][eE][rR]|[cC][oO][hH][eE][rR][eE]-[aA][iI]|[yY][oO][uU][bB][oO][tT]|[gG][rR][oO][kK]).*' }] },
    // SKIP on any host but the main site (portal, college and customer hosts route every path here).
    { source: '/:path((?:jobs|employers|layoffs|salaries|rankings|skills|top-employers|roles|search-firms|higher-education|workforce-boards|job-centers|economic-development|nonprofits|news|ai-courses|niches|network)/[a-z0-9][a-z0-9/_.-]*[a-z0-9])', missing: [{ type: 'host', value: '(?:www\\.)?launchyournextchapter\\.com' }] },
  ],
}

// Recruiter, coach, organization and candidate portals on their own hosts
// (src/lib/portal-hosts.ts).
function routePortalHost(request: NextRequest, h: PortalHost, pathname: string) {
  const search = request.nextUrl.search
  const toMain = () => NextResponse.redirect(`${mainOrigin()}${pathname}${search}`, 307)
  const rewrite = (to: string, portal: ReturnType<typeof cookieForAppPath>) => {
    const url = request.nextUrl.clone()
    url.pathname = to
    return updateSession(request, { portal, rewriteTo: url })
  }
  const cfg = HOSTS[h]
  // Shared plumbing, and app paths already in their own form (in-app links).
  if (/^\/(_next|api|ingest)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname) || pathname.startsWith('/auth/callback')) {
    return updateSession(request, { portal: cfg.mounts[0]?.cookie })
  }
  if (h === 'candidate' && CANDIDATE_ORG_PAGES.test(pathname)) return updateSession(request)
  const asApp = cookieForAppPath(h, pathname)
  if (asApp !== undefined || cfg.mounts.some((m) => m.path === pathname || pathname.startsWith(`${m.path}/`))) return updateSession(request, { portal: asApp })
  if (pathname === '/') return rewrite(cfg.home, cfg.mounts[0]?.cookie)
  const top = pathname.split('/')[1] ?? ''
  const rootMounted = cfg.mounts.some((m) => m.at === '')
  // A main-site page opened here (a link to /pricing from a portal).
  if (rootMounted && !PORTAL_ROOT_PAGES[cfg.mounts[0].path]?.has(top) && APP_TOP_LEVEL.has(top)) return toMain()
  const app = appPathFor(h, pathname)
  if (!app) return toMain()
  if (app.path === pathname) return updateSession(request, { portal: app.cookie })
  return rewrite(app.path, app.cookie)
}
