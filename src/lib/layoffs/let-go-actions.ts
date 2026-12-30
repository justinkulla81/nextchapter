'use server'

import { letGoFrom, suggestCompanies } from '@/lib/layoffs/let-go'
import type { CompanySuggestion, LetGoState } from '@/lib/layoffs/let-go-types'
import { allowByIp, HOUR_MS } from '@/lib/security/rate-limit'

const TOO_MANY = 'Too many searches from this network. Try again later.'

export async function suggestLetGoCompanies(typed: string): Promise<CompanySuggestion[]> {
  if (!(await allowByIp('let-go-suggest', 200, HOUR_MS))) return []
  return suggestCompanies(String(typed ?? '')).catch(() => [])
}

export async function showWhoIsHiring(_prev: LetGoState, formData: FormData): Promise<LetGoState> {
  const company = String(formData.get('company') ?? '').trim()
  const industry = String(formData.get('industry') ?? '').trim()
  if (formData.has('industry') && !industry) return { status: 'unknown', typed: company, error: 'Choose the kind of company it was.' }
  if (!company && !industry) return { status: 'ask', error: 'Enter the company that let you go.' }
  if (!(await allowByIp('let-go-search', 60, HOUR_MS))) return { status: 'ask', error: TOO_MANY }
  try {
    return await letGoFrom({ company, industry })
  } catch (error) {
    console.error('who is hiring failed:', error instanceof Error ? error.message : error)
    return { status: 'ask', error: 'That did not load. Try again in a minute.' }
  }
}
