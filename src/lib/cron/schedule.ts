import vercelConfig from '../../../vercel.json'

export interface CronSchedule {
  job: string
  path: string
  schedule: string
  /** Longest gap between healthy runs, in minutes, before the job counts as overdue. */
  maxGapMinutes: number
}

/** Job name for a cron path, as its runs are recorded: `/api/cron/gmail-sync` → `gmail-sync`, `/api/cron/rankings?run=b` → `rankings`. */
export function jobNameFromPath(path: string): string {
  return path.replace(/^\/api\/cron\//, '').replace(/\?.*$/, '')
}

/**
 * Expected interval of a vercel.json cron expression, in minutes. Only the
 * shapes this project uses are understood; anything else is treated as daily
 * so an unfamiliar schedule errs toward alerting late rather than never.
 */
export function intervalMinutes(expr: string): number {
  const [min, hour, dom, , dow] = expr.trim().split(/\s+/)
  const dayStep = dom?.match(/^\*\/(\d+)$/)
  if (dayStep) return Number(dayStep[1]) * 1440
  // A fixed day or range of days of the month (e.g. "28-31"): one real run a month.
  if (dom && /^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(dom)) return 31 * 1440
  if (dow && dow !== '*') return 7 * 1440
  const minStep = min?.match(/^\*\/(\d+)$/)
  if (minStep && hour === '*') return Number(minStep[1])
  if (hour === '*') return 60
  const hourStep = hour?.match(/^\*\/(\d+)$/)
  if (hourStep) return Number(hourStep[1]) * 60
  return 1440
}

/**
 * A job is overdue after missing two expected runs, plus an hour of slack for
 * platform scheduling jitter (Vercel may fire a cron minutes late).
 */
export function maxGapMinutes(expr: string): number {
  return intervalMinutes(expr) * 2 + 60
}

/**
 * Crons that run several small jobs in one slot (src/lib/cron/bundle.ts). Each listed job keeps its own route and
 * ledger row, so the watchdog and Job health judge it by name on the bundle's schedule.
 */
export const CRON_BUNDLES: Readonly<Record<string, readonly string[]>> = {
  'bundle-membership': ['demo-expiry', 'membership-lapse-check', 'membership-dossier-refresh', 'membership-market-check', 'membership-network-nudge', 'activity-streaks', 'benefits-network-expire-listings'],
  'bundle-daily-1300': ['week1-kickoff', 'candidate-email-dispatch', 'talent-intake', 'group-job-feeds'],
  'bundle-daily-1030': ['ai-crawler-prune', 'meeting-prep-send', 'mailing-autoassign', 'content-drafts', 'ats-job-board-feed', 'bid-evaluator'],
  'bundle-daily-1200': ['board-warm', 'job-search-daily', 'help-feedback-digest', 'research-inbox-sweep', 'research-monthly', 'saved-job-closures', 'firm-joined-notices', 'employer-brand-scan'],
  'bundle-search-pings': ['bing-url-submit', 'indexnow-seo-pages', 'google-indexing-jobs', 'indexnow-org-pages', 'indexnow-jobs'],
  'bundle-company-light': ['company-events', 'company-outcomes'],
  'bundle-tuesday-digests': ['market-digest-recruiters', 'market-digest-employers', 'weekly-read', 'market-digest-coaches', 'upgrade-offer', 'network-digest'],
  'bundle-wednesday': ['nudge-recruiter-network-unlock', 'win-back', 'competitor-boards'],
  'bundle-monday': ['layoff-roundup', 'senior-brief', 'outplacement-agent', 'course-scan', 'higher-ed-weekly', 'market-reality-snapshot', 'auto-assign-sprint', 'conference-recheck', 'population-snapshot', 'db-slow-query-report', 'employer-coverage-report', 'talent-digest', 'ui-claims', 'org-weekly-email', 'nen-weekly'],
  'bundle-gov-jobs': ['k12jobspot-feed', 'careersingov-feed', 'edjoin-feed', 'neogov-feed', 'gov-oracle-feed', 'gov-csod-feed', 'florida-state-feed', 'gov-workday-feed'],
  'bundle-gov-jobs-2': ['gov-taleo-feed', 'gov-ukg-feed', 'gov-nyc-feed', 'gov-keps-feed', 'gov-calcareers-feed', 'jobsreport-neogov', 'regional-employer-feed'],
  'bundle-sunday': ['project-domain-watch', 'partner-scores', 'workforce-boards', 'job-segments', 'newcomer-link-check', 'competitor-board-discovery'],
  'bundle-afternoon': ['lead-nurture', 'layoff-alerts', 'job-alerts', 'deadline-reminders', 'census-comms', 'notify-recruiters-new-candidates', 'backchannel-match', 'registration-reminders', 'interim-role-reverify', 'region-board-mail', 'mover-checkins'],
  'bundle-hourly-light': ['egress-watch', 'ai-spend-watch', 'not-found-held', 'indexnow-layoffs', 'mailing-verify', 'mailing-open-reconcile', 'topic-snapshots', 'layoff-outreach', 'layoff-backfill', 'warn-webhooks', 'org-feed', 'direct-reverify'],
  'bundle-every-5': ['lead-lifecycle', 'mailing-send', 'social-filings', 'slow-page-alert', 'inbox-receipts'],
  'bundle-data-light': ['ceo-speaking', 'higher-ed-nightly', 'blackbaud-sync', 'slate-sync', 'workday-sync', 'encompass-sync', 'dataverse-sync', 'recruit-sync', 'advance-sync', 'salesforce-sync', 'anthology-student-sync', 'peoplesoft-sync', 'populi-sync', 'hubspot-sync', 'canvas-sync', 'moodle-sync', 'brightspace-sync', 'entra-sync', 'google-groups-sync', 'blackboard-sync', 'okta-sync', 'hivebrite-sync', 'mailchimp-sync', 'constant-contact-sync', 'emma-sync', 'catalog-seeds', 'landed-to-managing', 'events-refresh', 'funding-opportunities', 'expire-job-postings', 'job-soc-fill', 'likely-openings', 'region-hiring-snapshot', 'ellucian-sync'],
  'bundle-market-data': ['market-size', 'pay-data', 'company-hiring-index', 'industry-layoffs', 'partner-benefits'],
  'bundle-contracts': ['competitor-awards', 'board-bids', 'federal-contracts'],
  'bundle-late-morning': ['mailing-drafts', 'staff-agents', 'news-discovery', 'seo-title-tests', 'competitor-board-trace'],
}

/**
 * Jobs that something outside Vercel's cron starts, watched like a cron: each call writes its own ledger row (recordExternalRun), so the
 * watchdog emails when one fails or stops coming. ncrawl-finalize: the job crawler's last call to /api/admin/jobs/import, which archives
 * the crawled postings the run did not find. It ran every 3-6 days in December 2026 (Dec 2, 5, 8, 14, 20); until it runs, listings the
 * crawl dropped stay live. Overdue after 7 days without one, and failed when the site refuses it (the over-half-archived guard).
 */
export const EXTERNAL_JOBS: readonly CronSchedule[] = [
  { job: 'ncrawl-finalize', path: '/api/admin/jobs/import', schedule: 'job crawler, every 3-6 days', maxGapMinutes: 7 * 1440 },
]

/** Every job the watchdog and Job health judge: the crons and the externally started jobs. */
export function watchedSchedules(): CronSchedule[] {
  // A route with several crons (competitor-watch, ?job=news, ?job=refresh) records every run under one name: judge it once, by its most
  // frequent schedule. Judged per address, the others never had a run on record and were reported overdue though they ran.
  const byJob = new Map<string, CronSchedule>()
  for (const s of [...cronSchedules(), ...EXTERNAL_JOBS]) {
    const held = byJob.get(s.job)
    if (!held || s.maxGapMinutes < held.maxGapMinutes) byJob.set(s.job, s)
  }
  return [...byJob.values()]
}

/**
 * Flag-gated jobs with a route but no cron while their flag is off, to save a slot (the limit is 100). Add the cron back
 * to vercel.json when switching one on: mobile-push (MOBILE_PUSH_ENABLED), supporter-digest (SUPPORTER_DIGEST_ENABLED),
 * conference-heads-up (CONFERENCE_HEADSUP_ENABLED).
 */

export function cronSchedules(): CronSchedule[] {
  return (vercelConfig.crons ?? []).flatMap((c) => {
    const job = jobNameFromPath(c.path)
    const jobs = CRON_BUNDLES[job]
    if (!jobs) return [{ job, path: c.path, schedule: c.schedule, maxGapMinutes: maxGapMinutes(c.schedule) }]
    return jobs.map((j) => ({ job: j, path: `/api/cron/${j}`, schedule: c.schedule, maxGapMinutes: maxGapMinutes(c.schedule) }))
  })
}

/**
 * Jobs that only pull in or tidy data, so running one again — after a failure,
 * or from the admin page — cannot double-send anything. Jobs that email
 * candidates, coaches or recruiters are deliberately absent.
 */
export const RERUN_SAFE_JOBS: ReadonlySet<string> = new Set([
  'crm-sync', 'gmail-sync', 'warn-sync', 'layoff-news', 'ats-job-board-feed', 'company-signals', 'company-events', 'company-outcomes', 'company-graph', 'company-hiring-index', 'company-hiring-pricing',
  'funding-opportunities', 'org-feed', 'content-drafts', 'catalog-seeds', 'federal-contracts', 'board-bids', 'competitor-awards', 'news-discovery', 'likely-openings',
  'workforce-boards', 'workforce-board-intel', 'refresh-youtube-content', 'conference-recheck',
  'expire-job-postings', 'job-soc-fill', 'benefits-network-expire-listings', 'board-reverify', 'phenom-feed', 'eightfold-feed', 'amazon-feed', 'schoolspring-feed', 'oracle-national-feed', 'interfolio-feed', 'applitrack-feed', 'usajobs-board-feed', 'board-revive', 'workable-feed', 'board-discovery', 'discovered-board-feed', 'discovered-workday-feed', 'workday-site-check', 'workday-national-feed', 'employer-sitemap-feed', 'regional-employer-feed', 'population-snapshot', 'region-hiring-snapshot', 'industry-layoffs', 'partner-benefits',
  'partner-scores', 'activity-streaks', 'board-light-rows', 'board-warm', 'occupations-warm', 'search-snapshots', 'closed-posting-snapshot', 'indexnow-jobs', 'indexnow-seo-pages', 'indexnow-layoffs', 'google-indexing-jobs', 'bing-url-submit', 'pivot-market', 'market-size', 'pay-data', 'ai-market', 'skills-market', 'board-figures', 'board-figures-roles', 'employer-live-figures', 'rankings', 'rankings-refresh', 'job-segments', 'page-warmup',
  // Downloads the DOL claims file and rewrites one BoardFigure row ('ui-claims'): a second run writes the same figure.
  'ui-claims',
  // Asks the AI assistants a fixed list of questions. It costs money, but the run stops at the monthly cap (src/lib/ai-visibility/run.ts), so a second click cannot overspend.
  'ai-citation-check',
  // Emails only the owner, and at most once per warning a day (src/lib/ai-spend/watch.ts): a second run sends nothing new.
  'ai-spend-watch',
  // Sends each mover check-in once (status SENT), so a second run sends nothing new.
  'mover-checkins',
  // Asks only newcomer links not checked in 25 days and writes verdicts; emails no one and unpublishes nothing.
  'newcomer-link-check',
  // Reads the Vercel project's domains; emails only the owner, and only when one is not covered.
  'project-domain-watch',
  // Rewrites the chamber list and scores; its Hunter lookups stop at the 200 the owner approved in total, so a second run spends nothing
  // already spent, and it emails no one (src/lib/chambers/contacts.ts).
  'chamber-prospects',
  // Evaluates open RFPs and grants with one AI call each, capped at 10 new a day counted across runs (src/app/api/cron/bid-evaluator), so a
  // second run spends nothing past the cap; emails no one.
  'bid-evaluator',
  // Reads competitor job boards and their employers' own job systems: known jobs are skipped by url, the CRM filing updates in place, and
  // it emails no one. A second run adds one more count row per board.
  'competitor-boards',
])

/** The rankings job builds three packs of lists by default; the admin "Run now" can rebuild one group on its own (src/app/api/cron/rankings). */
export const RANKINGS_GROUPS = ['places', 'functions', 'skills', 'workforce', 'college', 'industry', 'profile', 'support', 'metro'] as const
