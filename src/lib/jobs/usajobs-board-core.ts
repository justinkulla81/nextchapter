import { cleanJobLocation, screenImportedJob } from '@/lib/jobs/import-screen'
import { fetchText, htmlToText, type KeptJob } from '@/lib/jobs/gov-feed-core'
import { regionPlace } from '@/lib/jobs/regional-employer-boards'
import { regionalTitleLevel } from '@/lib/jobs/regional-screen'
import { statesFromLocation } from '@/lib/pay/market-pay'

// Federal jobs for the job board from USAJOBS. Two sources:
//  - The Search API (data.usajobs.gov/api/search): every open announcement, with its summary, duties, qualifications and
//    education text. It needs a free key registered to an email address; it is used when USAJOBS_API_KEY and
//    USAJOBS_USER_AGENT (that email) are set.
//  - Otherwise the Historic JOA API (data.usajobs.gov/api/historicjoa), which needs no key. It carries each announcement's
//    metadata but no job summary, so the description is built from its fields only. It is read by closing date (still
//    open from today), so the run spends its time on open announcements rather than on the ones that already closed.
// A full-time job in a Louisville-region town is also let in by the regional screen (regional-screen.ts). No database access.

export const HISTORIC_URL = 'https://data.usajobs.gov/api/historicjoa'

export interface HistoricJoa {
  usajobsControlNumber?: number
  hiringAgencyName?: string
  hiringDepartmentName?: string
  positionTitle?: string
  positionOpenDate?: string
  positionCloseDate?: string | null
  positionOpeningStatus?: string
  announcementNumber?: string
  appointmentType?: string
  workSchedule?: string
  payScale?: string
  minimumGrade?: string
  maximumGrade?: string
  salaryType?: string
  minimumSalary?: number
  maximumSalary?: number
  teleworkEligible?: string
  travelRequirement?: string
  securityClearanceRequired?: string
  securityClearance?: string
  supervisoryStatus?: string
  serviceType?: string
  totalOpenings?: string
  hiringpaths?: { hiringPath?: string }[]
  jobcategories?: { series?: string }[]
  positionlocations?: { positionLocationCity?: string; positionLocationState?: string; positionLocationCountry?: string }[]
}

const GRADE_PLANS = new Set(['GS', 'GG', 'GM', 'GL', 'GP', 'SL', 'ST', 'NH', 'NK', 'NJ', 'NG', 'FV', 'YA', 'YC', 'AD', 'ES', 'SV'])

export function gradedTitle(j: HistoricJoa): string {
  const title = (j.positionTitle ?? '').trim()
  const plan = j.payScale ?? ''
  const grade = j.maximumGrade ?? ''
  if (!title || !GRADE_PLANS.has(plan) || !grade || /\b(GS|GG|GM|SES|SL|ST)\b|\d{2}\s*$/i.test(title)) return title
  return `${title} (${plan}-${grade})`
}

function describe(j: HistoricJoa, text?: string): string {
  const lines: string[] = []
  const org = [j.hiringAgencyName, j.hiringDepartmentName].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')
  if (org) lines.push(`Federal position with ${org}.`)
  if (j.announcementNumber) lines.push(`Announcement number: ${j.announcementNumber}.`)
  if (j.payScale && j.minimumGrade) lines.push(`Pay plan and grade: ${j.payScale}-${j.minimumGrade}${j.maximumGrade && j.maximumGrade !== j.minimumGrade ? ` to ${j.payScale}-${j.maximumGrade}` : ''}.`)
  const series = j.jobcategories?.map((c) => c.series).filter(Boolean).join(', ')
  if (series) lines.push(`Occupational series: ${series}.`)
  if (j.appointmentType || j.workSchedule) lines.push(`${[j.appointmentType, j.workSchedule].filter(Boolean).join(', ')}.`)
  if (j.supervisoryStatus === 'Y') lines.push('Supervisory position.')
  if (j.teleworkEligible === 'Y') lines.push('Telework eligible.')
  if (j.travelRequirement) lines.push(`Travel: ${j.travelRequirement}.`)
  if (j.securityClearanceRequired === 'Y') lines.push(`Security clearance: ${j.securityClearance ?? 'required'}.`)
  if (j.totalOpenings) lines.push(`Openings: ${j.totalOpenings}.`)
  if (j.positionCloseDate) lines.push(`Closes ${j.positionCloseDate}.`)
  if (text) lines.push('', text)
  lines.push('Full announcement and how to apply: see the USAJOBS listing.')
  return lines.join('\n')
}

/** The board row inputs for an open-to-the-public federal announcement, or why it is skipped. */
export function joaToKept(j: HistoricJoa, now: Date, text?: string): { keep: true; kept: KeptJob; closesAt: Date | null } | { keep: false; reason: string } {
  if (!j.usajobsControlNumber || !j.positionTitle) return { keep: false, reason: 'incomplete' }
  if (!j.hiringpaths?.some((h) => h.hiringPath === 'The public')) return { keep: false, reason: 'not open to the public' }
  if (j.positionOpeningStatus && !/accepting/i.test(j.positionOpeningStatus)) return { keep: false, reason: 'not accepting applications' }
  const closes = j.positionCloseDate ? new Date(j.positionCloseDate + 'T23:59:59Z') : null
  if (closes && closes.getTime() < now.getTime()) return { keep: false, reason: 'closed' }
  const loc = j.positionlocations?.find((l) => !l.positionLocationCountry || /united states/i.test(l.positionLocationCountry)) ?? j.positionlocations?.[0]
  const location = loc ? [loc.positionLocationCity, loc.positionLocationState].filter(Boolean).join(', ') || null : null
  const title = gradedTitle(j)
  const employer = [j.hiringAgencyName, j.hiringDepartmentName].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || 'U.S. federal government'
  const description = describe(j, text)
  let verdict = screenImportedJob(title, location, { companyName: employer, description })
  if (!verdict.keep && regionPlace(location) && /full/i.test(j.workSchedule ?? '')) {
    // The Louisville region's screen (owner approved 2026-12-10): a full-time professional, clinical or teaching job there.
    const level = regionalTitleLevel(j.positionTitle ?? '')
    if (level) verdict = { keep: true, level, location: cleanJobLocation(location) }
  }
  if (!verdict.keep) return { keep: false, reason: verdict.reason }
  const yearly = j.salaryType === 'Per Year' && Number(j.minimumSalary) > 0
  const opened = j.positionOpenDate ? new Date(j.positionOpenDate) : null
  return {
    keep: true,
    closesAt: closes,
    kept: {
      url: `https://www.usajobs.gov/job/${j.usajobsControlNumber}`,
      level: verdict.level,
      location: verdict.location,
      posting: {
        title, employer, location: verdict.location, state: statesFromLocation(location).states[0] ?? null, description,
        postedAt: opened && !Number.isNaN(opened.getTime()) ? opened : null,
        employmentType: /full/i.test(j.workSchedule ?? '') ? 'full_time' : /part/i.test(j.workSchedule ?? '') ? 'part_time' : null,
        salaryMin: yearly ? Math.round(Number(j.minimumSalary)) : null,
        salaryMax: yearly ? Math.round(Number(j.maximumSalary ?? j.minimumSalary)) : null,
      },
    },
  }
}

/** Pages of the Historic JOA API from `first` to the end, until `deadline` (ms since epoch). */
async function pageHistoric(first: string, deadline: number): Promise<{ joas: HistoricJoa[]; complete: boolean }> {
  let url: string | null = first
  const joas: HistoricJoa[] = []
  while (url) {
    if (Date.now() > deadline) return { joas, complete: false }
    let body: string | null = null
    for (let attempt = 0; attempt < 3 && !body; attempt++) body = await fetchText(url, 30_000)
    if (!body) return { joas, complete: false }
    const d = JSON.parse(body) as { paging?: { next?: string | null }; data?: HistoricJoa[] }
    joas.push(...(d.data ?? []))
    url = d.paging?.next ? `https://data.usajobs.gov${d.paging.next}` : null
  }
  return { joas, complete: true }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** Announcements opened in the last `days` days, paged 500 at a time, until `deadline` (ms since epoch). */
export async function fetchRecentJoas(days: number, deadline: number): Promise<{ joas: HistoricJoa[]; complete: boolean }> {
  const today = new Date()
  const start = new Date(today.getTime() - days * 86_400_000)
  return pageHistoric(`${HISTORIC_URL}?StartPositionOpenDate=${ymd(start)}&EndPositionOpenDate=${ymd(today)}`, deadline)
}

/**
 * Announcements still open: closing from today to `days` days out. An announcement that opened months ago and is still
 * open is in this list and not in an opened-recently window; one that already closed is in neither.
 */
export async function fetchOpenJoas(days: number, deadline: number): Promise<{ joas: HistoricJoa[]; complete: boolean }> {
  const today = new Date()
  const end = new Date(today.getTime() + days * 86_400_000)
  return pageHistoric(`${HISTORIC_URL}?StartPositionCloseDate=${ymd(today)}&EndPositionCloseDate=${ymd(end)}`, deadline)
}

// ---- Search API (needs USAJOBS_API_KEY and USAJOBS_USER_AGENT) ----

export const SEARCH_URL = 'https://data.usajobs.gov/api/search'

export interface SearchItem {
  MatchedObjectId?: string
  MatchedObjectDescriptor?: {
    PositionID?: string
    PositionTitle?: string
    PositionLocation?: { CityName?: string; CountrySubDivisionCode?: string; CountryCode?: string; LocationName?: string }[]
    OrganizationName?: string
    DepartmentName?: string
    JobCategory?: { Name?: string; Code?: string }[]
    JobGrade?: { Code?: string }[]
    PositionSchedule?: { Name?: string }[]
    PositionOfferingType?: { Name?: string }[]
    QualificationSummary?: string
    PositionRemuneration?: { MinimumRange?: string; MaximumRange?: string; RateIntervalCode?: string }[]
    PublicationStartDate?: string
    ApplicationCloseDate?: string
    UserArea?: { Details?: { JobSummary?: string; LowGrade?: string; HighGrade?: string; HiringPath?: string[]; Education?: string; MajorDuties?: string[]; TeleworkEligible?: boolean; SupervisoryStatus?: boolean } }
  }
}

/** The Search API's credentials from the environment, or null when they are not both set. */
export function searchCredentials(env: Record<string, string | undefined> = process.env): { key: string; email: string } | null {
  const key = env.USAJOBS_API_KEY?.trim()
  const email = env.USAJOBS_USER_AGENT?.trim()
  return key && email ? { key, email } : null
}

const STATE_NAME_RE = /,\s*([A-Za-z .]+)$/

/** A Search API result as the Historic JOA shape joaToKept reads, and the posting text it carries. */
export function searchToJoa(item: SearchItem): { joa: HistoricJoa; text: string } | null {
  const d = item.MatchedObjectDescriptor
  const id = Number(item.MatchedObjectId)
  if (!d || !Number.isFinite(id) || id <= 0) return null
  const pay = d.PositionRemuneration?.[0]
  const details = d.UserArea?.Details
  const joa: HistoricJoa = {
    usajobsControlNumber: id,
    positionTitle: d.PositionTitle,
    hiringAgencyName: d.OrganizationName,
    hiringDepartmentName: d.DepartmentName,
    positionOpenDate: d.PublicationStartDate?.slice(0, 10),
    positionCloseDate: d.ApplicationCloseDate?.slice(0, 10) ?? null,
    positionOpeningStatus: 'Accepting Applications',
    announcementNumber: d.PositionID,
    workSchedule: d.PositionSchedule?.[0]?.Name,
    appointmentType: d.PositionOfferingType?.[0]?.Name,
    payScale: d.JobGrade?.[0]?.Code,
    minimumGrade: details?.LowGrade,
    maximumGrade: details?.HighGrade,
    salaryType: pay?.RateIntervalCode === 'PA' || /year/i.test(pay?.RateIntervalCode ?? '') ? 'Per Year' : pay?.RateIntervalCode,
    minimumSalary: pay?.MinimumRange ? Number(pay.MinimumRange) : undefined,
    maximumSalary: pay?.MaximumRange ? Number(pay.MaximumRange) : undefined,
    teleworkEligible: details?.TeleworkEligible ? 'Y' : undefined,
    supervisoryStatus: details?.SupervisoryStatus ? 'Y' : undefined,
    // The Search API is queried for jobs open to the public only (HiringPath=public).
    hiringpaths: [{ hiringPath: 'The public' }],
    jobcategories: (d.JobCategory ?? []).map((c) => ({ series: c.Code })),
    positionlocations: (d.PositionLocation ?? []).map((l) => {
      const city = (l.CityName ?? l.LocationName ?? '').replace(STATE_NAME_RE, '').trim()
      return { positionLocationCity: city, positionLocationState: l.CountrySubDivisionCode, positionLocationCountry: l.CountryCode === 'US' || !l.CountryCode ? 'United States' : l.CountryCode }
    }),
  }
  const text = [
    details?.JobSummary && `Summary: ${htmlToText(details.JobSummary)}`,
    details?.MajorDuties?.length && `Duties: ${details.MajorDuties.map((x) => htmlToText(x)).join(' ')}`,
    d.QualificationSummary && `Qualifications: ${htmlToText(d.QualificationSummary)}`,
    details?.Education && `Education: ${htmlToText(details.Education)}`,
  ].filter(Boolean).join('\n\n')
  return { joa, text }
}

/**
 * Every open announcement for the public from the Search API, 500 a page, until `deadline`: the Louisville region's duty
 * stations first (so a budget cut never drops them), then the whole country.
 */
export async function fetchSearchJoas(creds: { key: string; email: string }, deadline: number): Promise<{ items: { joa: HistoricJoa; text: string }[]; complete: boolean }> {
  const headers = { Host: 'data.usajobs.gov', 'User-Agent': creds.email, 'Authorization-Key': creds.key, Accept: 'application/json' }
  const seen = new Set<number>()
  const items: { joa: HistoricJoa; text: string }[] = []
  const queries = ['LocationName=Louisville,%20Kentucky&Radius=50', 'LocationName=Elizabethtown,%20Kentucky&Radius=25', '']
  let complete = true
  for (const q of queries) {
    for (let page = 1; ; page++) {
      if (Date.now() > deadline) return { items, complete: false }
      const url = `${SEARCH_URL}?HiringPath=public&ResultsPerPage=500&Fields=Full&Page=${page}${q ? `&${q}` : ''}`
      let body: { SearchResult?: { SearchResultItems?: SearchItem[]; UserArea?: { NumberOfPages?: string } } } | null = null
      for (let attempt = 0; attempt < 3 && !body; attempt++) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 30_000)
        try {
          const res = await fetch(url, { headers, signal: controller.signal })
          body = res.ok ? await res.json() : null
        } catch {
          body = null
        } finally {
          clearTimeout(timer)
        }
      }
      if (!body) { complete = false; break }
      const rows = body.SearchResult?.SearchResultItems ?? []
      for (const r of rows) {
        const m = searchToJoa(r)
        if (m && !seen.has(m.joa.usajobsControlNumber!)) { seen.add(m.joa.usajobsControlNumber!); items.push(m) }
      }
      const pages = Number(body.SearchResult?.UserArea?.NumberOfPages ?? 0)
      if (rows.length === 0 || page >= pages) break
    }
  }
  return { items, complete }
}
