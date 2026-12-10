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
import { lifecycleEmailsOn } from '@/lib/leads/lifecycle/config'
import { sendLifecycleEmail } from '@/lib/leads/lifecycle/send'
import { PUBLIC_JOB_LIVE_SQL, PUBLIC_JOB_STATIC_SQL } from '@/lib/jobs/public-job-page-server'
import { matchResumeToJob, JOB_MIN_CHARS, TEXT_MAX_CHARS } from '@/lib/tools/resume-job-match'
import { loadCountyContext } from '@/lib/workforce/county-context-data'
import { loadMetros } from '@/lib/workforce/metro-compare-data'
import { programBySlug } from '@/lib/relocate/programs'
import { countyOfProgram, pickAcrossPlaces, pickByTitle, summarizeAnyPlace, summarizePlaceMatch, type AnyPlaceMatch, type PlaceMatch } from '@/lib/relocate/match'
import { getRelocateSnapshot, getRelocateTitles } from '@/lib/relocate/store'

// The résumé box on a cities-that-pay-you-to-move page. Two steps, like the job-page box (src/lib/leads/resume-match.ts):
//  1. scoreResumeForPlace: the file is read on the server and compared with the area's open jobs by the same fixed rules as the
//     free résumé match tool. Nothing is stored and no model is called.
//  2. saveRelocateInterest: with an email, the résumé is stored (ResumeSubmissionLead), the move is recorded (WaitlistSignup,
//     audience relocate_resume) with whether the person agreed to have it shared with the area's workforce board, and the lead is
//     filed in the CRM. Nothing is sent to the board from here: the consent is recorded for the team to act on.
//  The list page's box (scoreResumeForAnyPlace) does the same across every place on the list, and its save (slug "any") keeps the
//  places the résumé fit best. Both saves send the welcome email with the matches, as the job-page box does.
// Data per check: up to 400 recent openings' titles in the area (~100 B each, ~40 KB), then the 15 whose titles fit the résumé
// best, descriptions cut to 8,000 characters (~120 KB). About 0.16 MB a check, rate-limited to 20 an hour per IP.

export type PlaceScoreState = { error?: string; result?: PlaceMatch } | undefined
export type AnyPlaceScoreState = { error?: string; result?: AnyPlaceMatch } | undefined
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

/**
 * The list page's box: one résumé against each place's newest openings, stored by the daily build ("relocate-titles", ~4,500
 * titles, held per instance for an hour, so a check reads nothing for them), then the 30 best-fitting titles (at most 3 a place)
 * in full, still-live ones only (descriptions cut to 8,000 characters, ~240 KB a check). Rate-limited to 10 an hour per IP.
 */
export async function scoreResumeForAnyPlace(_prev: AnyPlaceScoreState, formData: FormData): Promise<AnyPlaceScoreState> {
  if (!(await allowByIp('relocate-any-match', 10, HOUR_MS))) return { error: RATE_LIMITED_MESSAGE }
  const read = await readResume(formData.get('file') as File | null)
  if ('error' in read) return { error: read.error }
  try {
    const stored = await getRelocateTitles()
    if (!stored) return { error: 'The job lists for these places are being rebuilt. Try again in an hour.' }
    const titles = Object.entries(stored.bySlug).flatMap(([slug, jobs]) => jobs.map((j) => ({ ...j, slug })))
    const picked = pickAcrossPlaces(read.text, titles, 3, 30)
    const bodies = picked.length
      ? await prisma.$queryRaw<{ id: string; description: string | null }[]>(Prisma.sql`
          SELECT id, left(description, 8000) AS description FROM "ExclusiveJobPosting"
          WHERE id = ANY(${picked.map((j) => j.id)}) AND ${PUBLIC_JOB_STATIC_SQL} AND ${PUBLIC_JOB_LIVE_SQL}`)
      : []
    const bodyOf = new Map(bodies.map((b) => [b.id, b.description ?? '']))
    const scored = picked.flatMap((j) => {
      if (!bodyOf.has(j.id)) return [] // closed since the build
      const posting = `${j.title}\n${bodyOf.get(j.id) ?? ''}`.slice(0, TEXT_MAX_CHARS)
      return posting.length >= JOB_MIN_CHARS ? [{ slug: j.slug, job: j, result: matchResumeToJob(read.text, posting) }] : []
    })
    return { result: summarizeAnyPlace(titles.length, scored) }
  } catch (e) {
    console.error('relocate any-place match failed:', e instanceof Error ? e.message : e)
    return { error: GENERIC_ERROR }
  }
}

export async function saveRelocateInterest(_prev: RelocateSaveState, formData: FormData): Promise<RelocateSaveState> {
  if (text(formData, 'website', 200)) return { saved: true }
  const email = text(formData, 'email', 200).toLowerCase()
  if (!EMAIL.test(email) || isUndeliverableAddress(email)) return { error: 'Enter a valid email address.', email }
  const slug = text(formData, 'slug', 80)
  // "any": the list page's box, open to relocating; `places` are the slugs the résumé fit best (at most five).
  const any = slug === 'any'
  const program = any ? null : programBySlug(slug)
  if (!any && !program) return { error: 'We could not find that place. Reload the page and try again.', email }
  const matched = any ? text(formData, 'places', 600).split(',').map((s) => programBySlug(s.trim())).filter((p) => p != null).slice(0, 5) : [program!]
  const shareWithBoard = formData.get('shareWithBoard') === 'on'
  const topScore = Number(text(formData, 'topScore', 4)) || null

  if (!(await allowByIp('relocate-save', 10, HOUR_MS))) return { error: RATE_LIMITED_MESSAGE, email }
  if (!(await allowByTarget('relocate-save', email, 5, DAY_MS))) return { error: 'We already have a few from that address today. Try again tomorrow.', email }

  const file = formData.get('file') as File | null
  const read = await readResume(file)
  if ('error' in read) return { error: read.error, email }
  const snapshot = await getRelocateSnapshot()
  const boards = [...new Map(matched.flatMap((p) => { const b = snapshot?.areas.find((a) => a.slug === p.slug)?.board; return b ? [[b.id, b] as const] : [] })).values()]
  const board = any ? null : (boards[0] ?? null)
  const names = matched.map((p) => `${p.place}, ${p.st}`)
  const place = any ? (names.length ? names.join('; ') : 'anywhere on the list') : names[0]
  const shared = shareWithBoard && boards.length > 0

  try {
    const path = `leads/${crypto.randomUUID()}.${read.ext}`
    const { error: uploadError } = await createAdminClient().storage.from('resumes').upload(path, file!, { contentType: read.contentType })
    if (uploadError) return { error: 'Something went wrong storing your résumé. Try again.', email }
    await prisma.resumeSubmissionLead.create({
      data: {
        fullName: email.split('@')[0].slice(0, 120),
        email,
        targetRole: (any ? `Open to relocating: ${place}` : `Considering a move to ${place}`).slice(0, 160),
        filePath: path,
        fileName: file!.name.slice(0, 200),
        source: `relocate:${slug}`.slice(0, 120),
      },
    })
    await prisma.waitlistSignup.create({
      data: {
        audience: 'relocate_resume',
        payload: { email, slug, place, places: matched.map((p) => p.slug), program: program?.program ?? null, boardId: board?.id ?? null, boardName: board?.name ?? null, boards: boards.map((b) => ({ id: b.id, name: b.name })), shareWithBoard: shared, topScore, resumePath: path },
      },
    })
    const detail = `${any ? 'Open to relocating' : 'Considering a move'}: ${place}${shared ? `; agreed to share résumé with ${boards.map((b) => b.name).join(', ')}` : ''}`
    notifyNewLead({ email, channel: 'Relocation', detail })
    captureServerEvent(email, 'relocate_resume_saved', { slug, place, st: program?.st ?? null, places: matched.map((p) => p.slug), shareWithBoard: shared, boardIds: boards.map((b) => b.id), topScore })
    after(async () => {
      try {
        const personId = await fileLeadInCrm({ email, channel: 'Waitlist', detail, capturedAt: new Date() })
        // The welcome now, with the places in it, as the job-page résumé box sends (src/lib/leads/resume-match.ts).
        if (personId && lifecycleEmailsOn()) {
          await sendLifecycleEmail({
            email,
            variant: 'waitlist',
            step: 'welcome',
            context: { firstName: null, detail: 'relocate_resume', relocate: { places: names, any, topScore } },
            personId,
          })
        }
      } catch (e) {
        console.error('relocate lead filing failed:', e instanceof Error ? e.message : e)
      }
    })
    return { saved: true, email, shared }
  } catch (error) {
    console.error('relocate save failed:', error instanceof Error ? error.message : error)
    return { error: GENERIC_ERROR, email }
  }
}
