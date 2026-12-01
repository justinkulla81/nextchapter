// Which bids and awards are about what NextChapter sells: workforce services, career and training programs,
// job-seeker technology. Pure; used to sort the CRM lists so a roof repair or a loan-servicing contract does not
// sit above a one-stop operator RFP. Tested in src/test/bid-relevance.test.ts.

const FIT = /\b(career|careers|workforce|one[- ]?stop|wioa|youth|adult|dislocated|reemploy|re-employ|employment|employer|job|jobs|training|trainer|skills?|ai|artificial|platform|software|app|apps|digital|website|web|technology|case management|assessment|outreach|marketing|education|apprentice\w*|navigation|reentry|re-entry|scsep|rapid response|resume|coaching|counsel\w*|transition|upskill\w*|reskill\w*)\b/i
const MISFIT = /\b(roof|hvac|window|windows|snow|ice removal|janitorial|tennis|tree|trees|lease|office space|real estate|audit|auditing|tax|insurance|legal|appraisal|engineering|construction|renovation|renovations|food|dining|lodging|bus|shelter|landfill|remedial|hydraulic|mystery shopping|title insurance|property|pest|paving)\b/i

export function bidFitsUs(title: string): boolean {
  return FIT.test(title) && !MISFIT.test(title)
}

const AWARD_FIT = /(employ|workforce|job|career|training|reentry|re-entry|apprentice|scsep|wioa|dislocated|unemploy|older workers|transition)/i

export function awardIsWorkforce(a: { agency: string | null; description: string | null }): boolean {
  return /labor/i.test(a.agency ?? '') || AWARD_FIT.test(a.description ?? '')
}

// ── Rows the crawl files as bids that are not bids (owner approved the clean-up, 2026-11-30) ──

/** A form, answer sheet, template, schedule line or recording attached to a solicitation, filed as if it were one. */
const ATTACHMENT = /budget (form|worksheet|narrative)|\bbudget\b.*\.(pdf|docx?)|\(fillable\)|fillable form|q\s*(&|and|\+)\s*a\b|questions? and answers|responses? to (rfp )?(questions|inquiries)|final agency responses|inquiry period|response template|cover sheet|application workbook|property ?inventory|\.mp4\b|pre-?proposal conference|bidders'? conference|addendum|attachment [a-z]\b|^attachment\b|guidelines and notice|program budget\b|^download$|scope of work$/i

/** A listing page, a heading or an author page, not a solicitation. Explicit signals only: a real RFP titled "RFP: One-Stop Operator" must not match. */
const LISTING_TITLE = /information \/ documents|none currently|rfp portal$|^link to .*solicitations|purchasing rfp\/qs|^public notices\b|public notices including|\/public notices$|^rfp\/public notices|^see the active requests|^solicitation response openings|^itb\s*[-–]\s*formal|^calls for bids|current opportunities \/ past opportunities|contract services and information|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}|^rfp\s*-\s*rfq\s*-|\s-\s*(rfp\/rfq|itb-rfp)$|^rfp\s*-\s*[A-Z][a-z]+ [A-Z][a-z]+( [A-Z]{2,4})?$/i
/** "Request For Proposals - Broome-Tioga Workforce NY": the request words, then only an organization's name. */
const LISTING_HEADING = /^(\w+ )?(rfp\/rfi information|requests? for (proposals?|quotes?|qualifications?)( \((rfp|rfq)\))?(\/(proposals?|quotes?)| or quote| and requests for quotes)?(\/request for information \(rfi\))?)\s*[-–:]\s*(about\s*:\s*|work with\s*)?(.+)$/i
const ORG_WORDS = /\b(workforce|works!?|board|partnership|council|district|anc|worklink|michigan|commission|counties|county|development area)\b/i
const SERVICE_WORDS = /format|services?|program|operator|consult|engineer|older|youth|adult|dislocated|training|coaching|design|audit|marketing|study|grant/i

function isListing(title: string, url: string): boolean {
  if (/\/author\//i.test(url)) return true
  if (LISTING_TITLE.test(title)) return true
  const m = LISTING_HEADING.exec(title)
  return !!m && ORG_WORDS.test(m[m.length - 1]) && !SERVICE_WORDS.test(m[m.length - 1])
}

/** A questions-and-answers file, cover sheet or budget form, known by its link. */
const ATTACHMENT_URL = /(^|[-_/])(qa|q-and-a|q-a)([-_.]|$)|questions-and-answers|cover-sheet|budget-form/i

/** County or city purchasing with no workforce angle: roofs, paving, trash bags. Only explicit misfit words with no fit word. */
const UNRELATED = /\b(roof|roofing|hvac|window cleaning|snow|tennis court|turf|trail|paving|courthouse|jail|food services|trash|liner bags|solid waste|landfill|hydraulic|brownfield|environmental assessments?|construction services|final design|security card access|library courier|ups replacement|uninterruptible power|lease space|office space|real estate brokerage|reconnecting communities|csah)\b/i

/** A 4-digit year in the link path or title, all before this year, and no current or later year: an old document. */
function staleYear(title: string, url: string, now: Date): boolean {
  const y = now.getUTCFullYear()
  const years = [...`${title} ${decodeURIComponent(url).replace(/[?#].*$/, '')}`.matchAll(/(?<![\d-])(20[1-3]\d)(?![\d])/g)].map((m) => +m[1])
  return years.length > 0 && years.every((x) => x < y)
}

export type JunkReason = 'ATTACHMENT' | 'LISTING' | 'UNRELATED' | 'STALE'

/**
 * Why a crawled "bid" is not a live solicitation worth a row in the open list, or null when it may be one.
 * Used by the weekly crawl (status JUNK) and by the one-time clean-up script, so the two cannot drift apart.
 */
export function bidJunkReason(b: { title: string; url: string; deadline: Date | null }, now: Date): JunkReason | null {
  const t = b.title.replace(/[​\s]+/g, ' ').trim()
  if (ATTACHMENT.test(t) || ATTACHMENT_URL.test(b.url.replace(/[?#].*$/, ''))) return 'ATTACHMENT'
  if (isListing(t, b.url)) return 'LISTING'
  if (UNRELATED.test(t) && !/\b(career|workforce|wioa|job|training|employment|youth|dislocated)\b/i.test(t)) return 'UNRELATED'
  if (!b.deadline && staleYear(t, b.url, now)) return 'STALE'
  return null
}
