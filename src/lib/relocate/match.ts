// The pure parts of the relocation résumé check: which county a program sits in, which of the area's openings to compare a résumé
// with, and the summary the page shows. No database, so each rule is unit-tested.

import { placeKey, placeKeys } from '@/lib/workforce/places'
import { stem, tokenize, type JobMatchResult } from '@/lib/tools/resume-job-match'
import type { RelocateProgram } from '@/lib/relocate/programs'

/** The county a program place sits in: its explicit FIPS, else the city through the place-county lookup. */
export function countyOfProgram(p: Pick<RelocateProgram, 'st' | 'city' | 'fips'>, placeCounty: Record<string, string>): string | null {
  if (p.fips) return p.fips
  return [p.city, placeKey(p.city), ...placeKeys(p.city)].map((k) => placeCounty[`${p.st}|${k}`]).find(Boolean) ?? null
}

// Words in a job title that say nothing about the work.
const TITLE_NOISE = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'associate', 'assistant', 'staff', 'principal', 'i', 'ii', 'iii', 'iv', 'remote', 'hybrid', 'part', 'time', 'full', 'temporary', 'contract', 'the', 'and', 'of', 'for', 'to', 'in', 'at', 'a', 'an', 'with', '-', '/', '&'])

/** A title's working words, stemmed. */
const titleStems = (title: string) => tokenize(title).filter((w) => w.length >= 2 && !TITLE_NOISE.has(w) && !/^\d+$/.test(w)).map(stem)

/**
 * The openings to compare a résumé with: those whose title's working words the résumé says most of ("data analyst" when the résumé
 * says data and analyst). Ties keep the input order (newest first). Openings whose title shares no word with the résumé are left
 * out, so a nurse's résumé is not scored against software jobs.
 */
export function pickByTitle<J extends { title: string }>(resume: string, jobs: J[], n: number): J[] {
  const have = new Set(tokenize(resume).map(stem))
  return jobs
    .map((j, i) => {
      const words = titleStems(j.title)
      const hit = words.filter((w) => have.has(w)).length
      return { j, i, fit: words.length ? hit / words.length : 0, hit }
    })
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.fit - a.fit || b.hit - a.hit || a.i - b.i)
    .slice(0, n)
    .map((x) => x.j)
}

export interface PlaceMatch {
  /** Openings in the area we looked through (newest first, up to 400). */
  looked: number
  /** Openings compared with the résumé in full. */
  compared: number
  matches: { jobId: string; title: string; company: string; city: string | null; score: number; band: JobMatchResult['band']; bandLabel: string }[]
  /** Terms the closest openings ask for that the résumé does not say, most common first. */
  gaps: string[]
}

export function summarizePlaceMatch(looked: number, scored: { job: { id: string; title: string; company: string; city: string | null }; result: JobMatchResult }[]): PlaceMatch {
  const top = [...scored].sort((a, b) => b.result.score - a.result.score).slice(0, 6)
  const count = new Map<string, number>()
  for (const s of top) for (const m of s.result.missing) if (m.skill || m.required) count.set(m.term, (count.get(m.term) ?? 0) + 1)
  return {
    looked,
    compared: scored.length,
    matches: top.map((s) => ({ jobId: s.job.id, title: s.job.title, company: s.job.company, city: s.job.city, score: s.result.score, band: s.result.band, bandLabel: s.result.bandLabel })),
    gaps: [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([t]) => t),
  }
}
