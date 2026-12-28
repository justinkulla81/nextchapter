// Sample applicants for a demo's applicant tracker and the dev preview: made-up people on example.com, never stored. Pure.

import type { ApplicantStage, TrackedApplicant } from './applicant-tracker-rules'

export interface TrackerJob {
  id: string
  title: string
  location: string | null
  status: string
  createdAt: Date
}

/** Fictional applicants for a demo (example.com addresses), never stored. */
export function sampleApplicants(jobs: TrackerJob[], now = new Date()): TrackedApplicant[] {
  const people: [string, string, ApplicantStage, string | null][] = [
    ['Dana Whitfield', 'Louisville, KY', 'NEW', null],
    ['Marcus Ortega', 'Moving from Columbus, OH', 'REVIEWING', 'Strong on reporting. Ask about start date.'],
    ['Priya Raman', 'Jeffersonville, IN', 'INTERVIEW', 'Second interview Thursday.'],
    ['Tom Becker', 'Lexington, KY', 'NOT_A_FIT', null],
    ['Alicia Grant', 'Moving from Atlanta, GA', 'HIRED', 'Starts January 12.'],
  ]
  return jobs.slice(0, 2).flatMap((j, ji) =>
    people.slice(ji, ji + 4).map(([name, location, stage, note], i): TrackedApplicant => ({
      id: `sample:${j.id}:${i}`,
      postingId: j.id,
      source: 'APPLIED',
      name,
      email: `${name.split(' ')[0].toLowerCase()}.nctest${ji * 4 + i + 1}@example.com`,
      phone: null,
      linkedInUrl: null,
      location,
      stage,
      note,
      appliedAt: new Date(now.getTime() - (i + 1) * 2 * 86_400_000),
      hiredAt: stage === 'HIRED' ? new Date(now.getTime() - 86_400_000) : null,
    })),
  )
}

