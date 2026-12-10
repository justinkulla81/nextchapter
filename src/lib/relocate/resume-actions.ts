'use server'

import { after } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'
import { allowByIp, allowByTarget, DAY_MS, HOUR_MS, RATE_LIMITED_MESSAGE } from '@/lib/security/rate-limit'
import { captureServerEvent } from '@/lib/posthog/server'
import { isUndeliverableAddress } from '@/lib/email/resend-client'
import { readResume } from '@/lib/leads/read-resume'
import { notifyNewLead } from '@/lib/leads/notify-new-lead'
import { fileLeadInCrm } from '@/lib/leads/lifecycle/file-lead'
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { matchResumeToJob, JOB_MIN_CHARS, TEXT_MAX_CHARS } from '@/lib/tools/resume-job-match'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { programBySlug } from '@/lib/relocate/programs'
import { countyOfProgram, pickByTitle, summarizePlaceMatch, type PlaceMatch } from '@/lib/relocate/match'
import { getRelocateSnapshot } from '@/lib/relocate/store'

// The résumé box on a cities-that-pay-you-to-move page. Two steps, like the job-page box (src/lib/leads/resume-match.ts):
//  1. scoreResumeForPlace: the file is read on the server and compared with the area's open jobs by the same fixed rules as the
//     free résumé match tool. Nothing is stored and no model is called.
//  2. saveRelocateInterest: with an email, the résumé is stored (ResumeSubmissionLead), the move is recorded (WaitlistSignup,
//     audience relocate_resume) with whether the person agreed to have it shared with the area's workforce board, and the lead is
//     filed in the CRM. Nothing is sent to the board from here: the consent is recorded for the team to act on.
// Data per check: up to 400 recent openings' titles in the area (~100 B each, ~40 KB), then the 15 whose titles fit the résumé
// best, descriptions cut to 8,000 characters (~120 KB). About 0.16 MB a check, rate-limited to 20 an hour per IP.

export type PlaceScoreState = { error?: string; result?: PlaceMatch } | undefined
export type RelocateSaveState = { error?: string; saved?: boolean; email?: string; shared?: boolean } | undefined

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const GENERIC_ERROR = 'Something went wrong. Try again in a minute.'
const text = (formData: FormData, k: string, max: number) => ((formData.get(k) as string | null) ?? '').trim().slice(0, max)

/** The area's city keys by state: every place in the area's counties (its metro, else its county). */
async function areaCities(slug: string): Promise<{ states: string[]; keys: string[] } | null> {
  const p = programBySlug(slug)
  if (!p) return null
  const [{ placeCounty }, metros] = await Promise.all([loadCountyContext(), loadMetros()])
  const fips = countyOfProgram(p, placeCounty)
  if (!fips) return null
  const counties = new Set(metros.find((m) => m.counties.includes(fips))?.counties ?? [fips])
  const states = new Set<string>()
  const keys = new Set<string>()
  for (const [k, f] of Object.entries(placeCounty)) {
    if (!counties.has(f)) continue
    const [st, city] = k.split('|')
    states.add(st)
    keys.add(city)
  }
  return keys.size ? { states: [...states], keys: [...keys] } : null
}

export async function scoreResumeForPlace(_prev: PlaceScoreState, formData: FormData): Promise<PlaceScoreState> {
  if (!(await allowByIp('relocate-match', 20, HOUR_MS))) return { error: RATE_LIMITED_MESSAGE }
  const slug = text(formData, 'slug', 80)
  const area = await areaCities(slug)
  if (!area) return { error: 'We could not find that place. Reload the page and try again.' }
  const read = await readResume(formData.get('file') as File | null)
  if ('error' in read) return { error: read.error }
  try {
    const titles = await prisma.$queryRaw<{ id: string; title: string; company: string; city: string | null }[]>(Prisma.sql`
      SELECT id, title, "companyName" AS company, "locationCity" AS city FROM "ExclusiveJobPosting"
      WHERE ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL}
        AND "locationState" = ANY(${area.states}) AND lower("locationCity") = ANY(${area.keys})
      ORDER BY "createdAt" DESC LIMIT 400`)
    const picked = pickByTitle(read.text, titles, 15)
    const bodies = picked.length
      ? await prisma.$queryRaw<{ id: string; description: string | null }[]>(Prisma.sql`
          SELECT id, left(description, 8000) AS description FROM "ExclusiveJobPosting" WHERE id = ANY(${picked.map((j) => j.id)})`)
      : []
    const bodyOf = new Map(bodies.map((b) => [b.id, b.description ?? '']))
    const scored = picked.flatMap((j) => {
      const posting = `${j.title}\n${bodyOf.get(j.id) ?? ''}`.slice(0, TEXT_MAX_CHARS)
      return posting.length >= JOB_MIN_CHARS ? [{ job: j, result: matchResumeToJob(read.text, posting) }] : []
    })
    return { result: summarizePlaceMatch(titles.length, scored) }
  } catch (e) {
    console.error('relocate match failed:', e instanceof Error ? e.message : e)
    return { error: GENERIC_ERROR }
  }
}

export async function saveRelocateInterest(_prev: RelocateSaveState, formData: FormData): Promise<RelocateSaveState> {
  if (text(formData, 'website', 200)) return { saved: true }
  const email = text(formData, 'email', 200).toLowerCase()
  if (!EMAIL.test(email) || isUndeliverableAddress(email)) return { error: 'Enter a valid email address.', email }
  const slug = text(formData, 'slug', 80)
  const program = programBySlug(slug)
  if (!program) return { error: 'We could not find that place. Reload the page and try again.', email }
  const shareWithBoard = formData.get('shareWithBoard') === 'on'
  const topScore = Number(text(formData, 'topScore', 4)) || null

  if (!(await allowByIp('relocate-save', 10, HOUR_MS))) return { error: RATE_LIMITED_MESSAGE, email }
  if (!(await allowByTarget('relocate-save', email, 5, DAY_MS))) return { error: 'We already have a few from that address today. Try again tomorrow.', email }

  const file = formData.get('file') as File | null
  const read = await readResume(file)
  if ('error' in read) return { error: read.error, email }
  const area = (await getRelocateSnapshot())?.areas.find((a) => a.slug === slug) ?? null
  const board = area?.board ?? null
  const place = `${program.place}, ${program.st}`

  try {
    const path = `leads/${crypto.randomUUID()}.${read.ext}`
    const { error: uploadError } = await createAdminClient().storage.from('resumes').upload(path, file!, { contentType: read.contentType })
    if (uploadError) return { error: 'Something went wrong storing your résumé. Try again.', email }
    await prisma.resumeSubmissionLead.create({
      data: {
        fullName: email.split('@')[0].slice(0, 120),
        email,
        targetRole: `Considering a move to ${place}`.slice(0, 160),
        filePath: path,
        fileName: file!.name.slice(0, 200),
        source: `relocate:${slug}`.slice(0, 120),
      },
    })
    await prisma.waitlistSignup.create({
      data: {
        audience: 'relocate_resume',
        payload: { email, slug, place, program: program.program, boardId: board?.id ?? null, boardName: board?.name ?? null, shareWithBoard: shareWithBoard && !!board, topScore, resumePath: path },
      },
    })
    const detail = `Considering a move to ${place}${shareWithBoard && board ? `; agreed to share résumé with ${board.name}` : ''}`
    notifyNewLead({ email, channel: 'Relocation', detail })
    captureServerEvent(email, 'relocate_resume_saved', { slug, place, st: program.st, shareWithBoard: shareWithBoard && !!board, boardId: board?.id ?? null, topScore })
    after(async () => {
      try {
        await fileLeadInCrm({ email, channel: 'Waitlist', detail, capturedAt: new Date() })
      } catch (e) {
        console.error('relocate lead filing failed:', e instanceof Error ? e.message : e)
      }
    })
    return { saved: true, email, shared: shareWithBoard && !!board }
  } catch (error) {
    console.error('relocate save failed:', error instanceof Error ? error.message : error)
    return { error: GENERIC_ERROR, email }
  }
}
