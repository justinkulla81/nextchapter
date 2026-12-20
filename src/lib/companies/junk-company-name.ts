/**
 * Names the job feeds and the layoff readers hand us that are not an employer (owner, 2026-12-20: "Stop the feeds from creating junk
 * company names again"). On 2026-12-20 eight such companies held 89 postings: "Corporate" (a department in a Jooble feed; the postings were
 * D.R. Horton's, Houston Methodist's and others'), "Super", "Inter", "Artificial Intelligence Company", "Commercial/Industrial HVAC".
 * A posting with one of these names is saved with no company, so it never becomes a directory page. Pure, so the rules are tested.
 *
 * Checked against every company name in production on 2026-12-20: real employers made of ordinary words ("Defense Logistics Agency",
 * "American International Group", "Premier Health", "CARE International", "Fast Company", "Agency Insurance Company") pass.
 */

// A department, a work arrangement, or a word that is only ever part of a name, as the whole name.
const BARE = new RegExp(
  '^(' +
    [
      'corporate( office| offices| headquarters| hq)?', 'headquarters', 'hq', 'head office', 'home office', 'main office',
      'remote( work| job| jobs| position| us| usa)?', 'work from home', 'wfh', 'hybrid', 'on[- ]?site', 'in[- ]?office',
      'nationwide', 'multiple locations', 'various locations', 'usa', 'us', 'united states',
      'super', 'inter', 'global', 'national', 'international', 'group', 'holdings', 'solutions', 'services', 'company', 'companies',
      'enterprises?', 'partners', 'industries', 'consulting', 'staffing', 'recruiting', 'recruiter', 'employer', 'client', 'our client',
      'the client', 'hiring company', 'fortune (100|500|1000)( company)?', 'private (firm|company)', 'hiring', 'careers?', 'jobs?', 'confidential( company| employer| client)?',
      'technology', 'tech', 'transportation', 'education', 'healthcare', 'hvac', 'fintech', 'banking', 'marketing', 'manufacturing',
      'construction', 'engineering', 'logistics', 'software', 'insurance', 'finance', 'e-?commerce', 'ai', 'artificial intelligence',
    ].join('|') +
    ')\\.?$',
  'i',
)

const ADJECTIVE = words(`a an the our leading top major large small mid midsize mid-size sized growing fast-growing established
  well-established reputable private privately held public innovative premier prestigious confidential fortune 100 500 1000 national global
  regional local international us american`)
// Said only by a description, never by a name.
const DESCRIBES = words('a an our local leading growing fast-growing established well-established reputable privately midsize mid-size sized confidential client employer')
const INDUSTRY = words(`commercial industrial residential hvac healthcare health medical hospital technology tech ai artificial intelligence
  software saas fintech financial finance banking insurance manufacturing construction engineering logistics transportation retail
  hospitality consulting legal law accounting pharmaceutical pharma biotech energy utility utilities marketing media telecom aerospace
  defense automotive education nonprofit non-profit government ecommerce e-commerce real estate`)
const ENTITY = words('company companies firm client employer organization organisation business startup start-up agency provider corporation corp group')
const JOIN = words('and of in for &')
const DESCRIPTION_END = words('company companies firm startup start-up organization organisation')

function words(s: string): Set<string> {
  return new Set(s.split(/\s+/).filter(Boolean))
}

/** True when the name is a department, a placeholder or a description, never an employer. */
export function isJunkCompanyName(name: string | null | undefined): boolean {
  const t = (name ?? '').replace(/\s+/g, ' ').trim()
  if (!t) return true
  if (BARE.test(t)) return true
  const raw = t.split(/[\s,]+/).filter(Boolean)
  const tokens = t.split(/[\s/,]+/).map((w) => w.replace(/^[^A-Za-z0-9&]+|[^A-Za-z0-9&-]+$/g, '')).filter(Boolean)
  const lower = tokens.map((w) => w.toLowerCase())
  if (lower.length === 0) return true
  // Every word generic, or it is someone's name.
  if (!lower.every((w) => ADJECTIVE.has(w) || INDUSTRY.has(w) || ENTITY.has(w) || JOIN.has(w))) return false
  // ...and something that only a description says.
  if (lower.some((w) => DESCRIBES.has(w))) return true
  // "Law firm", "a global logistics company": a name is written in capitals, a description is not.
  if (tokens.some((w) => /^[a-z]/.test(w) && !JOIN.has(w))) return true
  // "Commercial/Industrial HVAC": industries joined by slashes.
  if (raw.some((w) => w.includes('/')) && lower.every((w) => INDUSTRY.has(w) || JOIN.has(w))) return true
  // "Manufacturing Company", "Accounting Firm": industries and then the kind of entity.
  const last = lower[lower.length - 1]
  return DESCRIPTION_END.has(last) && lower.length > 1 && lower.slice(0, -1).every((w) => INDUSTRY.has(w) || JOIN.has(w))
}

/**
 * An SEC filer's tail on a company's name ("Applied Materials Inc /De", "Babcock International Group PLC/ADR", "Toyota Motor Corp/"):
 * the state of incorporation or the ADR marker, never part of the name people use. Removed only after a legal word, so "Arlington/Roe"
 * and "Comm/Net" stay as written.
 */
export function stripFilerTail(name: string): string {
  return name
    .replace(/\b(inc|corp|co|ltd|plc|ag|sa|nv|se|a\/s|holdings?|group|corporation|company|limited)\.?\s*(\/\s*(adr|[a-z]{2})\s*)+\/?\s*$/i, '$1')
    .replace(/\b(inc|corp|co|ltd|plc|corporation)\.?\s*\/\s*$/i, '$1')
    .trim()
}
