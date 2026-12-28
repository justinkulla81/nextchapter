// The NAICS sector of a layoff notice, worked out once per notice and stored on it (WarnNotice.naicsSector, sectorSource,
// sectorCheckedAt; SQL: prisma/manual/2026-12-21_warn-notice-sector.sql). Pure and client-safe; the job that stores it is
// ./industry-sector-run.ts.
//
// Two sources, in order, and nothing else:
//   1. The industry the filing publishes, when it carries a NAICS code ("54 Professional Scientific and Technical Services",
//      "31-33 Manufacturing", "48 (NAICS 488510)", "NAICS 524126"). Text without a code ("tech: Finance", "Research and
//      Development in Nanotechnology") is not read as a sector.
//   2. The industry of the employer's Company record, from the fixed list below. A Company industry that spans two sectors
//      ("Construction & Real Estate", "Energy & Utilities") is left out of the list.
// A notice neither source places stays unmapped: it is counted as "industry not published", never guessed into a sector.

/** The sectors as the county data, QCEW and the industry tracker group them (manufacturing, retail and transportation combined). */
export const INDUSTRY_SECTORS = [
  { code: '11', label: 'Agriculture', slug: 'agriculture' },
  { code: '21', label: 'Mining & energy', slug: 'mining-energy' },
  { code: '22', label: 'Utilities', slug: 'utilities' },
  { code: '23', label: 'Construction', slug: 'construction' },
  { code: '31-33', label: 'Manufacturing', slug: 'manufacturing' },
  { code: '42', label: 'Wholesale trade', slug: 'wholesale' },
  { code: '44-45', label: 'Retail', slug: 'retail' },
  { code: '48-49', label: 'Transportation & warehousing', slug: 'transportation-warehousing' },
  { code: '51', label: 'Information, media & telecom', slug: 'information-media-telecom' },
  { code: '52', label: 'Finance & insurance', slug: 'finance-insurance' },
  { code: '53', label: 'Real estate', slug: 'real-estate' },
  { code: '54', label: 'Professional & technical services', slug: 'professional-technical-services' },
  { code: '55', label: 'Corporate headquarters', slug: 'corporate-headquarters' },
  { code: '56', label: 'Admin & staffing', slug: 'admin-staffing' },
  { code: '61', label: 'Education', slug: 'education' },
  { code: '62', label: 'Health care', slug: 'health-care' },
  { code: '71', label: 'Arts & recreation', slug: 'arts-recreation' },
  { code: '72', label: 'Hotels & food service', slug: 'hotels-food-service' },
  { code: '81', label: 'Other services', slug: 'other-services' },
  { code: '92', label: 'Public administration', slug: 'public-administration' },
] as const

export type SectorCode = (typeof INDUSTRY_SECTORS)[number]['code']
export const SECTOR_CODES: readonly string[] = INDUSTRY_SECTORS.map((s) => s.code)
export const isSectorCode = (v: unknown): v is SectorCode => typeof v === 'string' && SECTOR_CODES.includes(v)
export const sectorLabel = (code: string | null | undefined) => INDUSTRY_SECTORS.find((s) => s.code === code)?.label ?? null
export const sectorBySlug = (slug: string) => INDUSTRY_SECTORS.find((s) => s.slug === slug) ?? null
export const sectorSlug = (code: string) => INDUSTRY_SECTORS.find((s) => s.code === code)?.slug ?? null

/** A two-digit NAICS code as the combined sector it sits in ("32" → "31-33"), or null when it is not a NAICS sector. */
export function combinedSector(two: string): SectorCode | null {
  if (['31', '32', '33'].includes(two)) return '31-33'
  if (['44', '45'].includes(two)) return '44-45'
  if (['48', '49'].includes(two)) return '48-49'
  return isSectorCode(two) ? two : null
}

/** The sector a filing's industry text names by its NAICS code, or null when it carries no code. */
export function sectorFromIndustryText(industry: string | null | undefined): SectorCode | null {
  const t = (industry ?? '').trim()
  if (!t) return null
  // A code at the start: "54 Professional ...", "31-33 Manufacturing", "56 - 2910: Remediation Services", "541330 Engineering".
  const lead = t.match(/^(\d{2})(?:\d{0,4})(?:\s*-\s*\d{2})?(?=\b|\s|$|[^\d])/)
  if (lead) return combinedSector(lead[1])
  // "NAICS 524126", "(NAICS 488510)", "NAICS: 52".
  const naics = t.match(/\bNAICS\b\D{0,4}(\d{2})\d{0,4}\b/i)
  if (naics) return combinedSector(naics[1])
  return null
}

/**
 * Company.industry (the fixed list the company lookup assigns) to a sector. Listed, not inferred: a name that spans two sectors
 * is not on the list, so those employers stay unmapped. "Technology & Software" is Information (NAICS 51: software publishing,
 * data and hosting, web platforms); "Pharmaceuticals & Biotech", "Medical Devices", "Aerospace & Defense", "Automotive & Mobility"
 * and "Consumer Packaged Goods" are the manufacturers those names describe (NAICS 31-33).
 */
export const COMPANY_INDUSTRY_SECTOR: Readonly<Record<string, SectorCode>> = {
  'Technology & Software': '51',
  'Media & Entertainment': '51',
  Telecommunications: '51',
  'Manufacturing & Industrial': '31-33',
  'Consumer Packaged Goods': '31-33',
  'Pharmaceuticals & Biotech': '31-33',
  'Medical Devices': '31-33',
  'Aerospace & Defense': '31-33',
  'Automotive & Mobility': '31-33',
  'Financial Services & Banking': '52',
  Insurance: '52',
  'Venture Capital & Private Equity': '52',
  'Transportation & Logistics': '48-49',
  'Retail & E-commerce': '44-45',
  'Hospitality, Travel & Food Service': '72',
  'Healthcare & Hospital Systems': '62',
  'Professional Services & Consulting': '54',
  'Advertising, Marketing & PR': '54',
  'Accounting & Audit': '54',
  'Legal Services': '54',
  'Staffing & Human Capital': '56',
  'Government & Public Sector': '92',
}

export function sectorFromCompanyIndustry(industry: string | null | undefined): SectorCode | null {
  return industry ? COMPANY_INDUSTRY_SECTOR[industry.trim()] ?? null : null
}

export type SectorSource = 'filing' | 'company'

/** The notice's sector and where it came from, or null when neither the filing nor the employer's record places it. */
export function noticeSector(n: { industry: string | null | undefined; companyIndustry: string | null | undefined }): { sector: SectorCode; source: SectorSource } | null {
  const filed = sectorFromIndustryText(n.industry)
  if (filed) return { sector: filed, source: 'filing' }
  const company = sectorFromCompanyIndustry(n.companyIndustry)
  return company ? { sector: company, source: 'company' } : null
}
