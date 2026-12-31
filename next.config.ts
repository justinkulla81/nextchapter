import type { NextConfig } from "next";
import { readdirSync } from "node:fs";
import renamedFirms from "./src/lib/search-firms/renamed-firms.json";
import { STATE_NAMES } from "./src/lib/workforce/places";
import { MAJOR, EXTRA_CITY_STATES } from "./src/lib/places/major-cities-data";
import { REGIONS } from "./src/lib/regions/regions";
import { STATE_WARN_LAWS } from "./src/lib/warn-guide/rules";

// Same region as NEXT_PUBLIC_POSTHOG_HOST (e.g. https://us.i.posthog.com or
// https://eu.i.posthog.com) — set once here since next.config.ts runs in
// Node, not the browser bundle.
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const posthogAssetHost = posthogHost.replace("https://", "https://").replace(/^https:\/\/(\w+)\./, "https://$1-assets.");

// Every cut-off of "white-collar-employment-report" from "white" on (a link wrapped
// or truncated in an email), so none of them 404s.
const REPORT_NAME = "white-collar-employment-report";
const REPORT_CUTOFFS = Array.from({ length: REPORT_NAME.length - 4 }, (_, i) => REPORT_NAME.slice(0, i + 5)).join("|");
// Every cut-off of a published edition's month ("o" ... "october"), for links cut inside the month.
const MONTH_CUTOFFS = [...new Set(["october", "september"].flatMap((m) => Array.from({ length: m.length }, (_, i) => m.slice(0, i + 1))))].join("|");

// A month and year that has no edition ("...-june-2026", before the report started, or one not yet out) goes to the newest
// edition instead of a 404. Published editions are read from the route folders, so a new edition is never redirected away.
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december";
const PUBLISHED_EDITIONS = readdirSync("src/app/reports").filter((d) => d.startsWith(`${REPORT_NAME}-`)).map((d) => d.slice(REPORT_NAME.length + 1));
const UNPUBLISHED_EDITION = `${REPORT_NAME}-(?!(?:${PUBLISHED_EDITIONS.join("|")})$)(?:${MONTHS})-\\d{4}`;

// Hosts that serve their own app at short addresses (src/lib/portal-hosts.ts, src/lib/org-hosts.ts). Redirects run before the
// proxy, so a rule for a main-site address that is also a portal page must skip these hosts: "Post a role" (/hiring/signup) went to
// the job board and recruiter and coach sign-up went to the job seeker's, until 2026-12-30. src/test/portal-redirects.test.ts checks it.
const PORTAL_HOST: { type: "host"; value: string }[] = [{ type: "host", value: "(?:recruiter|coach|employer|organization|workforce|highered)\\..+" }];

const nextConfig: NextConfig = {
  // The email handwriting route reads this font from disk at request time, so the build has to ship it with the function.
  outputFileTracingIncludes: { '/api/email/handwriting': ['./src/app/api/email/handwriting/Caveat-Bold.ttf'] },
  // /places/sitemap.xml queries every state's counties and the qualifying cities while the build prerenders it, and takes
  // longer than Next's 60 second default; every production deploy since 2026-10-26 failed on it. It refreshes every 6 hours at runtime.
  staticPageGenerationTimeout: 300,
  // The TypeScript step is 2.5 of a ~4.5 minute Vercel build, and CI (.github/workflows/ci.yml) already runs
  // `tsc --noEmit` on every push and PR. Skipped on Vercel only, so a local `next build` still type-checks.
  typescript: { ignoreBuildErrors: !!process.env.VERCEL },
  // Lets verification builds run into a throwaway directory
  // (NEXT_DIST_DIR=.next-verify-foo next build) instead of overwriting the
  // real .next a dev server or the deployed build might be using — this
  // var was referenced by verification steps throughout this project's
  // history but was never actually wired up here, so every "isolated"
  // build silently built into the normal .next instead (harmless, since
  // .next is gitignored, but not actually isolated). Defaults to Next's
  // own default when unset.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: {
    // A page whose data query times out while the build runs seven workers against the database is retried instead of
    // failing the whole deploy (a single /top-employers timeout did that on 2026-10-27).
    staticGenerationRetryCount: 3,
    // Default is 1MB — a real LinkedIn "Connections.csv" export (the file
    // the Networking page's CSV import Server Action reads) can exceed that
    // for anyone with a few thousand connections, which fails with a 413
    // ("Body exceeded 1 MB limit") before the action code ever runs.
    // Vercel itself turns away any request over 4.5 MB whatever this says, so forms promise and check 4 MB
    // (src/lib/uploads/browser-limit.ts).
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
  // Permanent redirect for the Hireability Report -> Market Reality rename
  // (the dashboard/hireability-report route moved to dashboard/market-reality).
  // Keeps old bookmarks/emails/external links working; internal links were
  // all updated to point at the new path directly rather than relying on this.
  //
  // Same pattern for the Crucible -> NEN rename (/crucible -> /noexperience):
  // :path* covers every sub-path uniformly, including the tokenized
  // /crucible/employers/contests/entry/[token] links already sitting in
  // candidates' inboxes from real contest-invite emails sent before this
  // rename — those keep working forever without any data migration. Every
  // internal link/redirect was updated to point at /noexperience directly;
  // this redirect exists only for already-external references.
  async redirects() {
    return [
      // noexperienceneeded.ai (with or without www) opens the challenge; any other address on it goes to the same one on the main
      // site. First, so no rule below answers on that domain. The Vercel domain itself must carry no redirect (it cannot name a page).
      ...[
        ['/', '/noexperience'],
        ['/:path+', '/:path+'],
      ].map(([source, path]) => ({
        source,
        has: [{ type: 'host' as const, value: '(?:www\\.)?noexperienceneeded\\.ai' }],
        destination: `https://launchyournextchapter.com${path}`,
        permanent: false,
      })),
      // Pages cached before 2026-10-26 (PR 506) still carry outside links stored without https, which browsers and
      // crawlers resolve under the state ("/economic-development/utah/garfield.utah.gov/..."). Real slugs never
      // contain a dot, so a dotted segment is one of those; send it to the state index, not the outside host.
      ...['economic-development', 'job-centers', 'workforce-boards'].map((kind) => ({
        // Not the sitemap files: /job-centers/sitemap/0.xml is a dotted segment under a "state" called sitemap.
        source: `/${kind}/:state((?!sitemap/)[^/]+)/:host([a-z0-9-]+(?:\\.[a-z0-9-]+)+)/:rest*`,
        destination: `/${kind}/:state`,
        permanent: true,
      })),
      // The industry "Nonprofit & Social Impact" became "Non-profit & Social Impact" (2026-11-03, #887), which changed its slug. Anything
      // that linked, indexed or embedded the old address keeps working: a permanent redirect for each place the slug is used.
      ...['/industries', '/feeds/industries', '/embed/hiring'].map((base) => ({
        source: `${base}/nonprofit-and-social-impact/:path*`,
        destination: `${base}/non-profit-and-social-impact/:path*`,
        permanent: true,
      })),
      // /membership became /alumni-plan (2026-11-04, the paid tier is the Alumni plan). Permanent, so links, search results and emails
      // that still carry the old address keep working.
      // Search firms whose stored name was a careers-page title ("Careers | Roberts Recruiting"): the old addresses go to the clean one.
      // Data and the reason: src/lib/search-firms/renamed-firms.json, prisma/manual/2026-11-05-clean-search-firm-names.sql.
      ...renamedFirms.flatMap((f) => [
        { source: `/search-firms/${f.oldSlug}`, destination: `/search-firms/${f.newSlug}`, permanent: true },
        { source: `/prepared/${f.oldSlug}`, destination: `/prepared/${f.newSlug}`, permanent: true },
        { source: `/prepared/${f.oldSlug}/:path+`, destination: `/prepared/${f.newSlug}/:path+`, permanent: true },
      ]),
      // /titles is a guessed address for the job titles index (a visitor typed it, 2026-11-14); it lives at /jobs/title. Permanent (2026-11-15) so search engines credit /jobs/title.
      // Economic development organizations that renamed themselves (2026-11-17, prisma/manual/2026-11-17_rename_six_edos.sql): the page
      // address follows the name, so each old address redirects permanently to the new one.
      ...[
        ['alabama', 'mobile-area-chamber-of-commerce', 'mobile-chamber'],
        ['florida', 'jacksonville-area-regional-development-partnership', 'jaxusa-partnership'],
        ['florida', 'manatee-county-economic-development-council', 'bradenton-area-economic-development-corporation'],
        ['florida', 'ocala-marion-county-economic-development-council', 'ocala-metro-chamber-and-economic-partnership'],
        ['florida', 'orlando-area-economic-development-commission', 'orlando-economic-partnership'],
        ['iowa', 'iowa-city-area-development-group', 'greater-iowa-city-inc'],
      ].map(([st, from, to]) => ({ source: `/economic-development/${st}/${from}`, destination: `/economic-development/${st}/${to}`, permanent: true })),
      // Greater Louisville Inc. renamed itself One Louisville; the two CRM records were merged (2026-11-17). Its claim page follows.
      { source: '/prepared/greater-louisville-inc', destination: '/prepared/one-louisville', permanent: true },
      { source: '/prepared/greater-louisville-inc/:path+', destination: '/prepared/one-louisville/:path+', permanent: true },
      { source: '/titles', destination: '/jobs/title', permanent: true },
      { source: '/titles/:slug', destination: '/jobs/title/:slug', permanent: true },
      { source: '/membership', destination: '/alumni-plan', permanent: true },
      // The signed-in page followed: /dashboard/membership became /dashboard/alumni-plan (2026-11-04). Permanent, because emails already sent link to the old address.
      { source: '/dashboard/membership', destination: '/dashboard/alumni-plan', permanent: true },
      // /skills/by and /skills/by/<dimension> are only folders of the skills lists, so they go to the skills hub.
      { source: '/skills/by', destination: '/skills', permanent: true },
      { source: '/skills/by/:dim', destination: '/skills', permanent: true },
      // /jobs/entry-level/category is only the folder of category pages, so it goes to the entry-level hub.
      { source: '/jobs/entry-level/category', destination: '/jobs/entry-level', permanent: true },
      // /feeds is the feeds directory page; /feeds/industries is only a folder of feeds, so it goes there.
      { source: '/feeds/industries', destination: '/feeds', permanent: true },
      // /rankings/topic/[family] is one topic's page; the folder itself has no page.
      { source: '/rankings/topic', destination: '/rankings', permanent: true },
      // /events/e/<slug>/<link> is one organization's event page; the folders above it have no page.
      { source: '/events/e', destination: '/events', permanent: true },
      { source: '/events/e/:slug', destination: '/events', permanent: true },
      // /hiring/<org>/<industry>-in-<city>-<st> is an organization's industry landing page; the folders above it have no page.
      // Not on the employer host, where /hiring is the hiring portal (/hiring/signup, /hiring/login).
      { source: '/hiring', missing: PORTAL_HOST, destination: '/jobs', permanent: true },
      { source: '/hiring/:slug', missing: PORTAL_HOST, destination: '/jobs', permanent: true },
      // Merged pages (owner approved each one, 2026-12-30): the chambers page into economic development, four college pages into higher education.
      { source: '/for-chambers', destination: '/for-economic-development#chambers', permanent: true },
      { source: '/for-colleges/:page(alumni-engagement|alumni-outcomes|alumni-giving|alumni-career-services)', destination: '/higher-education', permanent: true },
      // /for-colleges is only a folder (/for-colleges/integrations); its own address goes to the higher education page.
      { source: '/for-colleges', destination: '/higher-education', permanent: true },
      // People type the higher education address without its hyphen (404 alert 2026-11-30: /highereducation/majors).
      { source: '/highereducation', destination: '/higher-education', permanent: true },
      { source: '/highereducation/:path+', destination: '/higher-education/:path+', permanent: true },
      // Comparison pages live under /tools/ai-job-check/compare/[pair]; the folder itself has no page.
      { source: '/tools/ai-job-check/compare', destination: '/tools/ai-job-check', permanent: true },
      // Nothing lives at /search; people and search engines' site-search boxes expect it to run a job search (/jobs?q=).
      // Not on the recruiter host, where /search is the candidate search.
      { source: '/search', missing: PORTAL_HOST, destination: '/jobs', permanent: true },
      // /start has only persona pages (/start/[persona]); the bare address is what people type and bookmark (alert 2026-11-12).
      { source: '/start', destination: '/auth/signup', permanent: true },
      // Parent addresses that have only dynamic children and no page of their own (someone trims a URL, or a crawler
      // walks a breadcrumb up). Each goes to the nearest real page. src/test/route-orphans.test.ts fails when a new
      // parent like this appears without a redirect here or an entry in its allowlist.
      ...[
        ['/network', '/layoffs'],
        ['/network/company', '/layoffs'],
        ['/jobs/type', '/jobs'],
        ['/jobs/region', '/jobs'],
        // The region board on an organization's own address is served from /org-board/<host> (src/proxy.ts); the folder has no page.
        ['/org-board', '/jobs'],
        ['/authors', '/about'],
        ['/places/:state/city', '/places/:state'],
        ['/places/:state/county', '/places/:state'],
        ['/lp', '/for-organizations'],
        ['/ai-courses/level', '/ai-courses'],
        ['/ai-courses/for', '/ai-courses'],
        ['/ai-courses/from', '/ai-courses'],
        ['/ai-courses/course', '/ai-courses'],
      ].map(([source, destination]) => ({ source, destination, permanent: true })),
      // A company's page is /employers/<slug>; /company/<slug> and /companies/<slug> are the addresses people guess (404 alert,
      // 2026-12-03). The employer page sends an unknown slug on to the nearest real one.
      { source: '/company', destination: '/employers', permanent: true },
      { source: '/company/:slug', destination: '/employers/:slug', permanent: true },
      { source: '/companies/:slug', destination: '/employers/:slug', permanent: true },
      // Addresses crawlers and first-time visitors guess on any company site (the alert emails of 2026-10-28 were all
      // these, in one minute). Each goes to the nearest real page.
      ...[
        ['/about-us', '/about'],
        ['/team', '/about'],
        ['/contact-us', '/contact'],
        ['/partners', '/for-organizations'],
        ['/sponsorship', '/contact'],
        ['/speakers', '/conferences'],
        ['/call-for-speakers', '/conferences'],
        ['/cfp', '/conferences'],
        ['/organizers', '/conferences'],
        ['/organisers', '/conferences'],
        ['/login', '/auth/login'],
        ['/signin', '/auth/login'],
        ['/sign-in', '/auth/login'],
        ['/signup', '/auth/signup'],
        ['/sign-up', '/auth/signup'],
        ['/register', '/auth/signup'],
        ['/get-started', '/auth/signup'],
        ['/privacy', '/privacy-policy'],
        ['/cookies', '/privacy-policy'],
        ['/cookie-policy', '/privacy-policy'],
        ['/terms-of-service', '/terms'],
        ['/tos', '/terms'],
        ['/help', '/contact'],
        ['/support', '/contact'],
        ['/advertise', '/contact'],
        ['/advertising', '/contact'],
        ['/sponsor', '/contact'],
        ['/sponsors', '/contact'],
        ['/blog', '/insights'],
        ['/media', '/press'],
        ['/sitemap', '/sitemap.xml'],
        ['/home', '/'],
        ['/job-seekers', '/jobs'],
        ['/search-jobs', '/jobs'],
        ['/search-jobs/results', '/jobs'],
        ['/companies', '/employers'],
        ['/services', '/how-it-works'],
        ['/solutions', '/how-it-works'],
        ['/products', '/pricing'],
        ['/customers', '/for-organizations'],
        ['/partnerships', '/for-organizations'],
        ['/affiliate', '/refer'],
        ['/affiliates', '/refer'],
        ['/referral', '/refer'],
        ['/exhibitors', '/conferences'],
        ['/agenda', '/conferences'],
        ['/schedule', '/conferences'],
        ['/tickets', '/conferences'],
        ['/register-now', '/conferences'],
        ['/data/layoffs', '/data'],
        // The pay and skills data lives under /resources; /data/<topic> is the address people guess (/data/ai-skills-salary, 404 alert 2026-12-30).
        ...['ai-skills-salary', 'ai-skills-pay', 'ai-skills-pay-premium', 'ai-skills'].map((s) => [`/data/${s}`, '/resources/ai-skills-pay-premium']),
        ['/data/skills', '/resources/pay-data/skills'],
        ['/data/pay-data', '/resources/pay-data'],
        ['/data/pay', '/resources/pay-data'],
        ['/data/salaries', '/salaries'],
        // The layoff download lives under /data; /layoffs.csv and /layoffs.json are the addresses people guess (404 alert, Nov 2026).
        ['/layoffs.csv', '/data/layoffs.csv'],
        ['/layoffs.json', '/data/layoffs.json'],
      ].map(([source, destination]) => ({
        source,
        // /login and /signup are real pages on the portals' own hosts (recruiter., coach., highered., workforce.).
        ...(source === '/login' || source === '/signup' ? { missing: PORTAL_HOST } : {}),
        destination,
        permanent: true,
      })),
      // Other names for layoffs. People type and link these (job cuts, downsizing, a reduction in force or RIF, mass
      // firings, WARN notices); each lands on the layoff tracker, and a deeper address keeps its place
      // (/job-cuts/texas -> /layoffs/texas, /downsizing/company/acme -> /layoffs/company/acme). Permanent, so search
      // engines credit /layoffs. The "what is a RIF" and "fired vs laid off" questions have their own guides, linked from it.
      ...[
        'layoff', 'layoff-tracker', 'layoffs-tracker', 'layoff-list', 'laid-off', 'laidoff',
        'job-cuts', 'jobcuts', 'job-cut', 'job-losses', 'staff-cuts', 'headcount-reductions',
        'downsizing', 'downsizings', 'corporate-downsizing',
        'reduction-in-force', 'reductions-in-force', 'rif', 'rifs', 'rif-tracker',
        'workforce-reduction', 'workforce-reductions', 'restructuring', 'restructurings',
        'fired', 'firings', 'mass-firings', 'mass-layoffs', 'terminations',
        'warn', 'warn-notice', 'warn-notices', 'warn-act-notices',
      ].flatMap((alias) => [
        { source: `/${alias}`, destination: '/layoffs', permanent: true },
        { source: `/${alias}/:path+`, destination: '/layoffs/:path+', permanent: true },
      ]),
      // A state named in front of "layoffs" (/georgia-layoffs, /florida-layoffs/) is a natural address people and search
      // engines try; the page is /layoffs/<state>. Without this each one 404s and emails the owner.
      ...Object.values(STATE_NAMES).map((name) => {
        const slug = name.toLowerCase().replace(/[^a-z]+/g, '-')
        return { source: `/${slug}-layoffs`, destination: `/layoffs/${slug}`, permanent: true }
      }),
      // /layoffs/<state>/<anything> (a city or county tacked on) goes to the state page; the state is the deepest layoff page.
      // The state names are spelled out so this never catches /layoffs/company/x, /layoffs/2026/march or /layoffs/week/x.
      {
        source: `/layoffs/:state(${Object.values(STATE_NAMES).map((n) => n.toLowerCase().replace(/[^a-z]+/g, '-')).join('|')})/:path+`,
        destination: '/layoffs/:state',
        permanent: true,
      },
      // A state's postal code (/layoffs/tx) goes to its page (/layoffs/texas).
      ...Object.entries(STATE_NAMES).map(([code, name]) => ({
        source: `/layoffs/${code.toLowerCase()}`,
        destination: `/layoffs/${name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
        permanent: true,
      })),
      // A big city's name (/layoffs/rochester) goes to its state's page; the layoff pages are by state.
      ...(() => {
        const stateSlugs = new Set(Object.values(STATE_NAMES).map((n) => n.toLowerCase().replace(/[^a-z]+/g, '-')))
        const pairs: [string, string][] = [...MAJOR.map(([, st, city]) => [city, st] as [string, string]), ...EXTRA_CITY_STATES]
        const seen = new Set<string>()
        return pairs
          .filter(([city]) => !stateSlugs.has(city) && !seen.has(city) && seen.add(city))
          .map(([city, st]) => ({ source: `/layoffs/${city}`, destination: `/layoffs/${st}`, permanent: true }))
      })(),
      // /cities/houston and the like came in from outside links and 404ed (owner alerts, 2026-11-21). A big city goes to its
      // page under /places; any other /cities address goes to the places index.
      ...(() => {
        const seen = new Set<string>()
        return [...MAJOR.map(([, st, city]) => [city, st] as [string, string]), ...EXTRA_CITY_STATES]
          .filter(([city]) => !seen.has(city) && seen.add(city))
          .map(([city, st]) => ({ source: `/cities/${city}`, destination: `/places/${st}/city/${city}`, permanent: true }))
      })(),
      // A state's postal code where a page wants the state's name (/places/ky/city/louisville, /workforce-boards/ky, 404 alert
      // 2026-12-20) goes to the same address under the name (/places/kentucky/city/louisville). One rule per state covers every
      // family whose second segment is a state; no family has a two-letter page of its own. /layoffs/<code> has its own rules above.
      ...Object.entries(STATE_NAMES).flatMap(([code, name]) => {
        const c = code.toLowerCase()
        const n = name.toLowerCase().replace(/[^a-z]+/g, '-')
        return [
          { source: `/:family(economic-development|events|higher-education|job-centers|nonprofits|places|rapid-response|unemployment-benefits|workforce-boards)/${c}/:rest*`, destination: `/:family/${n}/:rest*`, permanent: true },
          { source: `/:family(data|feeds)/layoffs/${c}/:rest*`, destination: `/:family/layoffs/${n}/:rest*`, permanent: true },
          { source: `/resources/:guide(cobra-aca|warn-act)/${c}/:rest*`, destination: `/resources/:guide/${n}/:rest*`, permanent: true },
        ]
      }),
      // A state with no notice law of its own has no page under /resources/warn-act (only the states in STATE_WARN_LAWS do), and
      // "texas warn act" is a common search: those states go to the guide, which covers the federal law. Not permanent, so a
      // state page added later is not hidden by a cached redirect.
      ...Object.entries(STATE_NAMES)
        .filter(([code]) => !STATE_WARN_LAWS.some((l) => l.code === code))
        .map(([, name]) => ({ source: `/resources/warn-act/${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, destination: '/resources/warn-act', permanent: false })),
      // State pages with nothing below them: a city or anything else tacked on (/events/kentucky/louisville) goes to the state page.
      { source: '/:family(events|rapid-response|unemployment-benefits)/:state/:rest+', destination: '/:family/:state', permanent: true },
      { source: '/:family(data|feeds)/layoffs/:state/:rest+', destination: '/:family/layoffs/:state', permanent: true },
      { source: '/resources/:guide(cobra-aca|warn-act)/:state/:rest+', destination: '/resources/:guide/:state', permanent: true },
      // Section addresses with only fixed pages below them and none of their own: each goes to its main page.
      ...[
        ['/auth', '/auth/login'],
        ['/for-managers', '/for-managers/give-a-reference'],
        ['/checkin', '/checkin/weekly'],
        ['/jobs/alerts', '/jobs'],
        ['/jobs/search', '/jobs'],
        ['/updates', '/'],
        ['/updates/unsubscribe', '/'],
        ['/ab', '/'],
        ['/embed', '/data/embed'],
        ['/embed/:kind(ai-job-check|benefits|hiring|layoff-chart|layoffs)', '/data/embed'],
      ].map(([source, destination]) => ({ source, destination, permanent: false })),
      // Addresses feed readers and people guess for a site's feed and sitemap (/sitemap.rss, 404 alert 2026-12-07).
      ...['/rss', '/feed', '/rss.xml', '/feed.xml', '/atom.xml', '/sitemap.rss'].map((source) => ({ source, destination: '/feeds/layoffs', permanent: true })),
      { source: '/sitemap_index.xml', destination: '/sitemap-index.xml', permanent: true },
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/white-collar-employment-report', destination: '/reports/latest', permanent: false },
      // /i has no page of its own (404 alert 2026-12-20): it is the college and workforce portal app, whose front door is its sign-in.
      { source: '/i', destination: '/i/login', permanent: false },
      { source: '/cities', destination: '/places', permanent: true },
      { source: '/cities/:path*', destination: '/places', permanent: true },
      // The year page by its other names (/job-cuts-2026, /layoffs-2027 -> /layoffs/2027).
      ...['layoffs', 'layoff', 'job-cuts', 'downsizing', 'rifs', 'mass-layoffs'].map((alias) => ({
        source: `/${alias}-:year(202[6-9]|20[3-9]\\d)`,
        destination: '/layoffs/:year',
        permanent: true,
      })),
      { source: '/layoffs/year', destination: '/layoffs', permanent: true },
      // Years before 2026 have no layoff pages of their own (the year and month pages start at 2026). /layoffs/2025/august,
      // /layoffs/2020/april and the like were 404ing and emailing the owner; send any earlier year to the 2026 page.
      { source: '/layoffs/:year(20[0-1]\\d|202[0-5])', destination: '/layoffs/2026', permanent: true },
      { source: '/layoffs/:year(20[0-1]\\d|202[0-5])/:path+', destination: '/layoffs/2026', permanent: true },
      // redirect-non-candidate.ts sends contest employers here after sign-in; the address has no page of its own.
      { source: '/noexperience/employers', destination: '/noexperience/employers/contests', permanent: true },
      // Retired 2026-10-23: the website shows plans, not prices.
      {
        source: '/insights/outplacement-cost-per-employee',
        destination: '/outplacement',
        permanent: true,
      },
      // 2026-10-24: the coach platform page moved into the coaches page, which now carries its content.
      {
        source: '/coach-platform',
        destination: '/coaches',
        permanent: true,
      },
      {
        source: '/dashboard/hireability-report',
        destination: '/dashboard/market-reality',
        permanent: true,
      },
      // Meeting Prep used to live under /crm/rap-sheets; links in already-sent
      // briefing emails still point there.
      {
        source: '/support/admin/crm/rap-sheets/:path*',
        destination: '/support/admin/crm/meeting-prep/:path*',
        permanent: true,
      },
      {
        source: '/support/admin/crm/rap-sheets',
        destination: '/support/admin/crm/meeting-prep',
        permanent: true,
      },
      // The report's former name: editions and files published before the
      // rename stay reachable from emails, LinkedIn posts and search results.
      {
        source: '/reports/displacement-report-september-2026',
        destination: '/reports/white-collar-employment-report-september-2026',
        permanent: true,
      },
      {
        source: '/reports/displacement-report-2026-:rest',
        destination: '/reports/white-collar-employment-report-2026-:rest',
        permanent: true,
      },
      // Cut-off copies of the report link (a wrapped or truncated URL in an
      // email or post) end at "-" or at the bare name; send them to the newest edition.
      {
        source: `/reports/:cut(${REPORT_CUTOFFS})`,
        destination: '/reports/latest',
        permanent: true,
      },
      {
        source: '/reports/white-collar-employment-report-',
        destination: '/reports/latest',
        permanent: true,
      },
      {
        source: '/reports/white-collar-employment-',
        destination: '/reports/latest',
        permanent: true,
      },
      {
        source: '/reports/white-collar-employment-report',
        destination: '/reports/latest',
        permanent: true,
      },
      // A link cut inside the month or the year ("...-oct", "...-october-2"): the
      // month names its edition, so send a cut year to that edition, the rest to the newest.
      {
        source: '/reports/white-collar-employment-report-:month(october|september)-:year(2|20|202)',
        destination: '/reports/white-collar-employment-report-:month-2026',
        permanent: true,
      },
      {
        source: `/reports/white-collar-employment-report-:cut(${MONTH_CUTOFFS})`,
        destination: '/reports/latest',
        permanent: true,
      },
      {
        source: '/reports/white-collar-employment-report-:month(october|september)-',
        destination: '/reports/latest',
        permanent: true,
      },
      // The report name in base64 ("d2hpdGUt" is "white-"), whole or cut off: an email link scanner opened
      // /reports/d2hpdGUtY2 on 2026-12-30.
      {
        source: '/reports/:encoded(d2hpdGUt[\\w=-]*)',
        destination: '/reports/latest',
        permanent: false,
      },
      {
        source: `/reports/:edition(${UNPUBLISHED_EDITION})`,
        destination: '/reports/latest',
        permanent: false,
      },
      {
        source: '/crucible/:path*',
        destination: '/noexperience/:path*',
        permanent: true,
      },
    ];
  },
  // Routes PostHog's client SDK through our own domain so ad blockers that
  // target posthog.com/i.posthog.com don't silently drop analytics.
  async rewrites() {
    return [
      // 2026 has its own folder; every later year is one shared route (src/app/layoffs/year), so a new year needs no change here.
      { source: '/layoffs/:year(202[7-9]|20[3-9]\\d)', destination: '/layoffs/year/:year' },
      { source: '/layoffs/:year(202[7-9]|20[3-9]\\d)/:month([a-z]+)', destination: '/layoffs/year/:year/:month' },
      {
        source: "/ingest/static/:path*",
        destination: `${posthogAssetHost}/static/:path*`,
      },
      {
        source: "/ingest/:path*",
        destination: `${posthogHost}/:path*`,
      },
      {
        source: "/ingest/decide",
        destination: `${posthogHost}/decide`,
      },
      // College and workforce org portals: public addresses for the /i app
      // (its own login cookie; see src/lib/supabase/portal.ts).
      { source: "/highered/:path*", destination: "/i/:path*" },
      { source: "/workforce/:path*", destination: "/i/:path*" },
    ];
  },
  // Unhashed files in public/ otherwise get `max-age=0, must-revalidate`, so a returning
  // visitor re-checks every image and PDF on every page. A day plus a week of
  // stale-while-revalidate keeps them warm without pinning a replaced file for long.
  async headers() {
    const cacheable = "public, max-age=86400, stale-while-revalidate=604800";
    const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const supabaseWs = supabase.replace(/^https:/, "wss:");
    const isProd = process.env.NODE_ENV === "production";
    // Enforcing since 2026-10-15 after a two-day report-only soak (violations
    // are still reported to /api/csp-report and show in the Vercel logs as
    // "CSP violation: ..."). next/script and inline JSON-LD need
    // 'unsafe-inline'; admin-curated embeds are covered by frame-src https:.
    // To roll back, rename the header key below to
    // Content-Security-Policy-Report-Only.
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://www.googletagmanager.com https://www.google-analytics.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://snap.licdn.com`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      `media-src 'self' blob: ${supabase}`,
      // analytics.google.com is listed bare as well as with the wildcard: a CSP wildcard (*.analytics.google.com) does not match the
      // bare host, which is where Google Analytics sends its page views and events (blocked from 2026-10-15 until this was added).
      `connect-src 'self' ${supabase} ${supabaseWs} https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com https://stats.g.doubleclick.net https://*.g.doubleclick.net https://www.google.com https://px.ads.linkedin.com https://snap.licdn.com`,
      "frame-src 'self' https:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      // Violations land in the Vercel logs as "CSP violation: ..." — see
      // src/app/api/csp-report/route.ts. Check them before enforcing.
      "report-uri /api/csp-report",
    ].join("; ");
    const security = [
      { key: "Content-Security-Policy", value: csp },
      // includeSubDomains since 2026-10-21 (CASA prep): every subdomain is the
      // Vercel wildcard or Resend's click-tracking host (links.updates), and
      // all of them serve valid HTTPS. Not preloaded; that is a separate,
      // hard-to-undo submission at hstspreload.org.
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ];
    return [
      // /embed/* is meant to sit in other sites' iframes: same headers, but any site may frame it.
      { source: "/:path((?!embed/).*)", headers: security },
      {
        source: "/embed/:path*",
        headers: [
          ...security.filter((h) => h.key !== "Content-Security-Policy" && h.key !== "X-Frame-Options"),
          { key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'self'", "frame-ancestors *") },
        ],
      },
      // A region's board embed may be framed only by that region's own sites (RegionConfig.embedOrigins); listed after the /embed rule
      // so its Content-Security-Policy replaces the "any site" one.
      ...REGIONS.map((r) => ({
        source: `/embed/region-jobs/${r.slug}`,
        headers: [
          { key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'self'", `frame-ancestors 'self' ${r.embedOrigins.join(" ")}`) },
          { key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" },
        ],
      })),
      // The region boards read one shared snapshot; the CDN keeps each address (each filter) an hour, with a stale copy for a day.
      { source: "/jobs/region/:region([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] },
      // Pages that read the job-title scan are rendered per request (not at build) and kept by the CDN for six hours.
      // Next answers a per-request page with "private, no-store", which ignores a Cache-Control set here, so these pages were
      // never cached (checked live 2026-10-27: x-vercel-cache MISS every time). Vercel-CDN-Cache-Control is read by Vercel's CDN
      // alone and is not overridden; the browser still gets no-store.
      // The One Louisville demo reads one stored snapshot; the CDN keeps each market's page 10 minutes so visits rarely reach a server.
      { source: "/demo/louisville-talent", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=600, stale-while-revalidate=3600" }] },
      ...["/jobs/title", "/jobs/entry-level", "/jobs/internships", "/salaries", "/tools/pay-check", "/roles"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=21600, stale-while-revalidate=86400" }] })),
      // The bare /jobs board (newest openings, the same for everyone) is rendered per request because it reads searchParams, so the
      // CDN answered MISS on every crawler and visitor hit (checked live 2026-11-25). Kept 10 minutes, with a stale copy served for an
      // hour while it refreshes. Typed searches (q, loc, remote) are not cached: one can carry the per-IP "you have searched a lot" note.
      {
        source: "/jobs",
        missing: [{ type: "query", key: "q" }, { type: "query", key: "loc" }, { type: "query", key: "remote" }],
        headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=600, stale-while-revalidate=3600" }],
      },
      // One job's page (/jobs/<cuid>) is rendered per request and kept by the CDN for 3 days, in place of ISR (src/app/jobs/[id]/page.tsx).
      // Matched on the id's shape so the other /jobs/<segment> pages (title, industry, type, alerts), which are ISR, are untouched.
      { source: "/jobs/:id(c[a-z0-9]{20,30})", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=259200" }] },
      // Employer, city, county, college and layoff-company pages, the same way (2026-12-19), each kept as long as its old ISR lifetime.
      // Matched on their exact shapes so no ISR page gets the header (it upsets ISR's own caching): /employers/sitemap.xml has a dot,
      // and /higher-education/majors/<major> is left out by name.
      { source: "/employers/:slug([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=604800" }] },
      { source: "/places/:state([a-z-]+)/city/:city([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=604800" }] },
      { source: "/places/:state([a-z-]+)/county/:county([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=604800" }] },
      { source: "/higher-education/:state((?!majors\\b)[a-z-]+)/:college([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=604800" }] },
      { source: "/layoffs/company/:slug([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=86400" }] },
      // Workforce board, job center and economic development pages, the same way (2026-12-19). /<type>/sitemap/0.xml has a dot, so no match.
      ...["/workforce-boards/:state([a-z-]+)/:board([a-z0-9-]+)", "/job-centers/:state([a-z-]+)/:slug([a-z0-9-]+)", "/economic-development/:state([a-z-]+)/:slug([a-z0-9-]+)"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=604800" }] })),
      // Rendered per request, not at build; the CDN keeps each page for an hour.
      { source: "/sitemap.xml", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] },
      // The job sitemap shards (/jobs/sitemap/N.xml, ~11k URLs each) are rendered per request from the database. Without this the CDN
      // answered MISS every time (checked live 2026-11-09) and a cold shard took about 8.7 s, long enough for a crawler to give up.
      // Kept an hour, with a stale copy served while it refreshes, so a crawler almost always gets a cached file.
      { source: "/jobs/sitemap/:path*", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] },
      // Every other sitemap file, the same way (2026-11-13): /jobs/entry-level/sitemap.xml took over 120 s on a cold build and timed
      // out, then answered in under a second once cached. A crawler that hits the cold build gets nothing; with a stale copy served
      // while it refreshes, it always gets a file.
      ...["/sitemap-index.xml", "/sitemap-priority.xml", "/:dir*/sitemap.xml", "/:dir*/sitemap/:file"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] })),
      // The public AI course catalog is rendered per request (one small Course query) and kept by the CDN for an hour.
      { source: "/ai-courses/:path*", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] },
      { source: "/ai-courses", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] },
      // Generated competitor comparison pages (/vs/<competitor>) are rendered on first request and kept by the CDN for six hours.
      // Niche directory pages are rendered per request (company list read from the database) and kept by the CDN for six hours.
      ...["/niches", "/niches/:niche"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=21600, stale-while-revalidate=86400" }] })),
      { source: "/vs/:competitor", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=21600, stale-while-revalidate=86400" }] },
      // City-vs-city pages (/rankings/places/compare/<a>-vs-<b>) and their index: per request, kept by the CDN six hours.
      ...["/rankings/places/compare", "/rankings/places/compare/:pair([a-z0-9-]+)"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=21600, stale-while-revalidate=86400" }] })),
      // An organization's event page (/events/e/<slug>/<link>): per request, kept by the CDN ten minutes so a room scanning the QR at once reads it once.
      { source: "/events/e/:slug([a-z0-9-]+)/:link([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=600, stale-while-revalidate=3600" }] },
      // An organization's industry landing page (/hiring/<org>/<page>): per request, kept by the CDN ten minutes; it reads stored figures only.
      { source: "/hiring/:slug([a-z0-9-]+)/:page([a-z0-9-]+)", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=600, stale-while-revalidate=3600" }] },
      { source: "/top-employers", headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=3600, stale-while-revalidate=86400" }] },
      // Pay data pages are rendered per request (a heavy scan; a build-time prerender ran out of database connections on 2026-11-03) and kept by the CDN for six hours.
      ...["/resources/pay-data", "/resources/pay-data/:path*"].map((source) => ({ source, headers: [{ key: "Vercel-CDN-Cache-Control", value: "max-age=21600, stale-while-revalidate=86400" }] })),
      { source: "/images/:path*", headers: [{ key: "Cache-Control", value: cacheable }] },
      { source: "/marketing/:path*", headers: [{ key: "Cache-Control", value: cacheable }] },
      { source: "/guides/:path*", headers: [{ key: "Cache-Control", value: cacheable }] },
      { source: "/reports/:path*", headers: [{ key: "Cache-Control", value: cacheable }] },
    ];
  },
  poweredByHeader: false,
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
