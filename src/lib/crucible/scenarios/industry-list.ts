// The industry list alone (no scenarios), so the test page's browser code can show the picker without the answer keys.

export const CRUCIBLE_INDUSTRIES = [
  { key: 'data-centers', label: 'Data center operations' },
  { key: 'energy', label: 'Energy and utilities' },
  { key: 'healthcare', label: 'Healthcare administration' },
  { key: 'finance', label: 'Finance and accounting' },
  { key: 'customer-service', label: 'Customer service' },
  { key: 'sales', label: 'Sales' },
  { key: 'hr', label: 'HR and people' },
] as const

export type CrucibleIndustryKey = (typeof CRUCIBLE_INDUSTRIES)[number]['key']

export const isCrucibleIndustry = (v: unknown): v is CrucibleIndustryKey => typeof v === 'string' && CRUCIBLE_INDUSTRIES.some((i) => i.key === v)
export const crucibleIndustryLabel = (k: string | null | undefined): string | null => CRUCIBLE_INDUSTRIES.find((i) => i.key === k)?.label ?? null

