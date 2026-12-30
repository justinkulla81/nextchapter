'use server'

import { redirect } from 'next/navigation'
import { jobsAfter, suggestCompanies } from '@/lib/layoffs/let-go'
import { jobSearchHref, titleWords, type CompanySuggestion, type LetGoState } from '@/lib/layoffs/let-go-types'
import { saveJobSearchAlert, type SavedSearchState } from '@/lib/leads/actions'
import { afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import { allowByIp, HOUR_MS } from '@/lib/security/rate-limit'

const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max)

export async function suggestLetGoCompanies(typed: string): Promise<CompanySuggestion[]> {
  if (!(await allowByIp('let-go-suggest', 200, HOUR_MS))) return []
  return suggestCompanies(String(typed ?? '')).catch(() => [])
}

/** Step 1: the company and title they gave, answered with how many jobs are open. */
export async function findJobsAfterLayoff(_prev: LetGoState, formData: FormData): Promise<LetGoState> {
  const company = text(formData, 'company', 80)
  const typed = text(formData, 'title', 80)
  const title = titleWords(typed)
  if (!company) return { status: 'ask', company, title: typed, error: 'Enter the company that let you go.' }
  if (title.length < 2) return { status: 'ask', company, title: typed, error: 'Enter your job title.' }
  if (!(await allowByIp('let-go-search', 60, HOUR_MS))) return { status: 'ask', company, title: typed, error: 'Too many searches from this network. Try again later.' }
  return jobsAfter({ company, title })
}

/** Step 2: saves their email with the search, then opens the job search with it filled in. */
export async function saveAndSeeJobs(prev: SavedSearchState, formData: FormData): Promise<SavedSearchState> {
  const from = afterLayoffSource(text(formData, 'source', 100).split(':')[1])
  formData.set('source', from)
  const saved = await saveJobSearchAlert(prev, formData)
  if (!saved?.saved) return saved
  const like = text(formData, 'like', 80)
  redirect(jobSearchHref({ title: text(formData, 'q', 80), like: /^[a-z0-9-]+$/.test(like) ? like : null, from, saved: saved.confirmEmailed ? 'emailed' : 'yes' }))
}
