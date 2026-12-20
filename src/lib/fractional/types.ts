import type { Profession } from './professions'

export type PlatformKind = 'AI_TRAINING' | 'FRACTIONAL_EXEC' | 'FREELANCE' | 'EXPERT_NETWORK' | 'LEGAL' | 'ACCOUNTING_FINANCE' | 'HEALTHCARE' | 'MARKETING' | 'HR_SALES' | 'EDUCATION' | 'SCIENCE' | 'LANGUAGES' | 'REAL_ESTATE'

export const KIND_LABEL: Record<PlatformKind, string> = {
  AI_TRAINING: 'AI training',
  FRACTIONAL_EXEC: 'Fractional and interim',
  FREELANCE: 'Freelance marketplace',
  EXPERT_NETWORK: 'Expert network',
  LEGAL: 'Legal talent',
  HEALTHCARE: 'Healthcare talent',
  MARKETING: 'Marketing and creative talent',
  HR_SALES: 'HR, recruiting and sales talent',
  EDUCATION: 'Teaching and tutoring',
  SCIENCE: 'Science and research talent',
  LANGUAGES: 'Interpreting and translation',
  REAL_ESTATE: 'Real estate talent',
  ACCOUNTING_FINANCE: 'Finance and accounting talent',
}

export interface FractionalPlatform {
  slug: string
  name: string
  kind: PlatformKind
  /** The page a professional applies or joins from (the talent side, not the hire-talent side). */
  signupUrl: string
  /** Published hourly pay in USD, as the platform or a cited report states it. */
  pay: { low: number | null; high: number | null; note: string; source: string } | null
  /** A rate found only in a third-party report: shown with its source, never ranked. */
  payReported?: { text: string; source: string }
  /** Why no rate is published (the professional sets their own, a retainer, the client's price). */
  payNote?: string
  /** Trustpilot, for the talent-facing domain, on the day it was checked. */
  rating: { stars: number; reviews: number; url: string } | null
  professions: Profession[]
  countries: string
  vetting: string
  paidHow: string
  summary: string
}
