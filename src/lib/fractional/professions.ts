// The professions the fractional-work list is cut by: each gets its own page at /rankings/fractional-work/for-<slug>.
// `industries` maps the industry pages (src/lib/seo/topics.ts, by slug) that show this profession's platforms.

export const PROFESSIONS = {
  finance: { label: 'Finance', people: 'finance professionals', hero: 'function-finance', industries: ['financial-services-and-banking', 'venture-capital-and-private-equity', 'insurance'] },
  accounting: { label: 'Accounting', people: 'accountants', hero: 'function-finance', industries: ['accounting-and-audit'] },
  legal: { label: 'Legal', people: 'lawyers and legal professionals', hero: 'function-legal', industries: ['legal-services'] },
  consulting: { label: 'Consulting and strategy', people: 'consultants and strategy professionals', hero: 'function-strategy', industries: ['professional-services-and-consulting'] },
  executive: { label: 'Executive leadership', people: 'executives', hero: 'function-executive-leadership', industries: [] },
  marketing: { label: 'Marketing', people: 'marketers', hero: 'function-marketing', industries: ['advertising-marketing-and-pr', 'media-and-entertainment', 'retail-and-e-commerce', 'consumer-packaged-goods'] },
  software: { label: 'Software engineering', people: 'software engineers', hero: 'function-engineering', industries: ['technology-and-software', 'telecommunications'] },
  data: { label: 'Data and analytics', people: 'data and analytics professionals', hero: 'function-data-and-analytics', industries: ['technology-and-software'] },
  product: { label: 'Product management', people: 'product managers', hero: 'function-product', industries: [] },
  design: { label: 'Design', people: 'designers', hero: 'function-design', industries: [] },
  healthcare: { label: 'Healthcare', people: 'doctors, nurses and healthcare professionals', hero: 'function-clinical', industries: ['healthcare-and-hospital-systems', 'medical-devices'] },
  science: { label: 'Science and research', people: 'scientists and researchers', hero: 'function-research', industries: ['pharmaceuticals-and-biotech', 'agriculture-and-food-production', 'energy-and-utilities'] },
  writing: { label: 'Writing and editing', people: 'writers and editors', hero: 'function-marketing', industries: ['media-and-entertainment'] },
  education: { label: 'Education', people: 'teachers and educators', hero: 'function-academic', industries: ['education-and-edtech'] },
  operations: { label: 'Operations', people: 'operations professionals', hero: 'function-operations', industries: ['manufacturing-and-industrial', 'transportation-and-logistics', 'construction-and-real-estate', 'automotive-and-mobility', 'aerospace-and-defense', 'hospitality-travel-and-food-service', 'government-and-public-sector', 'non-profit-and-social-impact'] },
  hr: { label: 'HR and people', people: 'HR professionals', hero: 'function-human-resources', industries: ['staffing-and-human-capital'] },
  sales: { label: 'Sales', people: 'sales professionals', hero: 'function-sales', industries: [] },
  general: { label: 'Any background', people: 'people with any background', hero: 'function-administration', industries: [] },
  engineering: { label: 'Engineering', people: 'engineers', hero: 'industry-manufacturing-and-industrial', industries: ['manufacturing-and-industrial', 'aerospace-and-defense', 'automotive-and-mobility', 'energy-and-utilities', 'construction-and-real-estate'] },
  'real-estate': { label: 'Real estate', people: 'real estate professionals', hero: 'industry-construction-and-real-estate', industries: ['construction-and-real-estate'] },
  languages: { label: 'Languages', people: 'bilingual professionals and translators', hero: 'function-programs', industries: [] },
} as const

export type Profession = keyof typeof PROFESSIONS

export const PROFESSION_KEYS = Object.keys(PROFESSIONS) as Profession[]

/** The professions whose platforms an industry page shows, most specific first. */
export function professionsForIndustry(industrySlug: string): Profession[] {
  return PROFESSION_KEYS.filter((p) => (PROFESSIONS[p].industries as readonly string[]).includes(industrySlug))
}
