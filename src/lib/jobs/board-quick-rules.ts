import { US_STATES } from '@/lib/constants/us-states'
import { CRAWLER_FUNCTION_LABEL } from '@/lib/jobs/job-functions'

// What the quick job list looks up in the database (board-quick.ts): words, places and functions as patterns. Pure.

const literal = (v: string) => v.replace(/[\\%_]/g, '\\$&')

/**
 * ILIKE patterns that find any of a word's forms. Words of three letters or fewer ("HR", "VP", "AI") are looked for as whole words, by what
 * may stand next to them: as bare letters they are inside thousands of other words, and the index cannot look them up.
 */
export function wordPatterns(forms: readonly string[]): string[] {
  return forms.flatMap((form) => {
    const w = literal(form)
    return form.length > 3 ? [`%${w}%`] : [`${w} %`, `% ${w} %`, `${w},%`, `% ${w},%`, `%(${w})%`, `%/${w} %`, `% ${w}/%`, `% ${w}`]
  })
}

const STATE_NAME = new Map(US_STATES.map((s) => [s.code, s.name]))

/** ILIKE patterns for a job's location: the city when one is named, else the states by code and by name. */
export function quickPlaces(states: readonly string[], city: string | null): string[] {
  if (city) return [`%${literal(city)}%`]
  return states.flatMap((code) => {
    const name = STATE_NAME.get(code)
    return [`%, ${literal(code)}%`, ...(name ? [`%${literal(name)}%`] : [])]
  })
}

/** Names members' profiles use for a function that the board stores under another label. */
const ALSO: Record<string, string[]> = {
  'people and hr': ['Human Resources'],
  people: ['Human Resources'],
  hr: ['Human Resources'],
  data: ['Data & Analytics'],
  'project management': ['Programs', 'Operations'],
  'general management': ['Operations', 'Executive Leadership'],
}
const LABEL = new Map(Object.values(CRAWLER_FUNCTION_LABEL).map((l) => [l.toLowerCase(), l]))

/** The board's labels for the functions on a profile; empty when it names none the board knows. */
export function quickFunctionLabels(p: { primaryFunction?: string | null; secondaryFunction?: string | null; targetFunction?: string | null }): string[] {
  const out = new Set<string>()
  for (const f of [p.primaryFunction, p.secondaryFunction, p.targetFunction]) {
    const key = (f ?? '').trim().toLowerCase()
    if (LABEL.has(key)) out.add(LABEL.get(key)!)
    for (const l of ALSO[key] ?? []) out.add(l)
  }
  return [...out]
}
