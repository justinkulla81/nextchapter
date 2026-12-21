// Places open jobs that arrived with no occupation code (socCode) on one, from the title alone, with no AI.
//
// The crawler (ncrawl) tags its rows against the full O*NET list, but the app's own feeds (employer job systems, school
// districts, governments, USAJOBS) store none, and about a third of crawler rows miss too. On 2026-12-21 about 200k of
// 530k open jobs had no code, 42% of Louisville's, so any count by occupation (degree jobs on the One Louisville demo,
// the jobs report's occupation mix) left them out.
//
// Two steps, in order:
//  1. Hand-written rules for the families the app's Occupation table does not hold (it has 182 white-collar occupations):
//     nurses and other clinicians, physicians, teachers, school leaders, librarians, counselors, social workers. Codes and
//     titles come from the BLS Employment Projections list (src/lib/rankings/data/occupation-education.json), the same
//     list that says which occupations need a degree.
//  2. The app's title matcher (src/lib/careers/title-match.ts) on the cleaned title and its parts, EXACT or FUZZY only.
//     AMBIGUOUS and NONE stay unplaced: a wrong code is worse than none.
// A job neither step places gets "socCheckedAt" so it is not read again (prisma/manual/2026-12-21_job_soc_checked_at.sql).

import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { matchTitle, type TitleIndex } from '@/lib/careers/title-match'
import edu from '@/lib/rankings/data/occupation-education.json'

const BLS = (edu as { occupations: Record<string, { t: string; e: string }> }).occupations

export interface SocPick {
  socCode: string
  socTitle: string
  how: 'rule' | 'exact' | 'fuzzy'
}

// ── Cleaning ─────────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = { '&amp;': '&', '&#8211;': '–', '&#8212;': '—', '&#038;': '&', '&#39;': "'", '&quot;': '"', '&nbsp;': ' ' }

/** The title without the parts that are not the role: school year, job id, shift times, starred notes, "#2". */
export function cleanJobTitle(raw: string): string {
  return raw
    .replace(/&(amp|#8211|#8212|#038|#39|quot|nbsp);/g, (m) => ENTITIES[m] ?? ' ')
    .replace(/\*[^*]*\*?/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bjob\s*id\s*:?\s*\d+/gi, ' ')
    .replace(/\bstart\s*time\b.*$/i, ' ')
    .replace(/^\s*\d{3,}\s*[-–—:]\s*/, '')
    .replace(/#\s*\d+/g, ' ')
    .replace(/\b\d{1,2}(:\d{2})?\s*[ap]m?\s*[-–]\s*\d{1,2}(:\d{2})?\s*[ap]m?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The strings worth matching, best first: the whole cleaned title, then each part between dashes, pipes and colons, then
 * the part before the first comma of each ("RN, PICU, 7p-7a" -> "RN"). Commas stay in the whole title because the matcher
 * ignores word order ("Director, Product Management").
 */
export function titleVariants(raw: string): string[] {
  const clean = cleanJobTitle(raw)
  const out: string[] = []
  const add = (s: string) => {
    const t = s.replace(/[,;]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (t.length >= 2 && !out.includes(t)) out.push(t)
  }
  add(clean)
  const parts = clean.split(/\s[-–—]\s|\s*[|:/]\s*|\s[-–—]|[-–—]\s/).map((p) => p.trim()).filter(Boolean)
  // "General Manager-Power Systems Division": a bare hyphen after two or more words also ends the role.
  for (const p of [...parts]) {
    const m = p.match(/^(\S+(?:\s+\S+)+?)-([A-Za-z].*)$/)
    if (m && m[1].includes(' ')) parts.push(m[1], m[2])
  }
  for (const p of parts) add(p)
  for (const p of parts) if (p.includes(',')) add(p.split(',')[0])
  return out
}

// ── Rules for the families the Occupation table lacks ────────────────────

type Level = 'preschool' | 'elementary' | 'middle' | 'high' | null

function schoolLevel(t: string): Level {
  if (/\b(pre-?k|preschool|pre-school|early childhood|head start)\b/.test(t)) return 'preschool'
  if (/\bhigh school\b|\b(9th|10th|11th|12th) grade\b|\bsecondary\b/.test(t)) return 'high'
  if (/\bmiddle school\b|\bjunior high\b|\b(6th|7th|8th) grade\b/.test(t)) return 'middle'
  if (/\belementary\b|\bprimary school\b|\b(kindergarten|1st|2nd|3rd|4th|5th) grade\b/.test(t)) return 'elementary'
  return null
}

const NOT_CLINICIAN = /\b(billing|coding|coder|recruit\w*|liaison|sales|marketing|scheduler|scheduling|credentialing|revenue|reimbursement|practice manager|services manager|account|representative|analyst|software|informatics)\b/

/** The 6-digit SOC a rule gives, or null. Works on the lower-cased cleaned title. */
export function ruleSoc(raw: string): string | null {
  const t = cleanJobTitle(raw).toLowerCase()

  // School leaders, librarians, counselors. "Principal" alone is a level ("Principal Engineer"), so it needs a school.
  if (/\bassistant principal\b|\bvice principal\b/.test(t)) return '11-9032'
  if (/\bprincipal\b/.test(t) && /\b(school|elementary|academy)\b/.test(t) && !/\bprincipal (engineer|scientist|consultant|architect|analyst)\b/.test(t)) return '11-9032'
  if (/\blibrarian\b|\blibrary media\b|\bschool media\b/.test(t)) return '25-4022'
  if (/\b(school|guidance|elementary school|high school|middle school) counselor\b|\bcounselor\b.*\bschool\b/.test(t)) return '21-1012'

  // Teachers. JCPS "ECE" is Exceptional Child Education (special education); MSD, LBD, EBD, FMD are its classrooms.
  if (/\b(instructional|implementation|academic|literacy|math|reading) coach\b/.test(t) && /\b(school|elementary|academy|ece|district)\b/.test(t)) return '25-9031'
  if (/\bteacher\b/.test(t) && !/\b(assistant|aide|para\w*|substitute|teacher'?s? (aide|assistant))\b/.test(t)) {
    const level = schoolLevel(t)
    if (/\b(ece|special education|sped|exceptional|msd|lbd|ebd|fmd|resource teacher|intervention teacher)\b/.test(t)) {
      return level === 'preschool' ? '25-2051' : level === 'elementary' ? '25-2052' : level === 'middle' ? '25-2057' : level === 'high' ? '25-2058' : '25-2059'
    }
    if (/\bcte\b|career (and|&) technical|career-technical/.test(t)) return level === 'middle' ? '25-2023' : '25-2032'
    if (/\bkindergarten teacher\b/.test(t)) return '25-2012'
    if (level === 'preschool') return '25-2011'
    if (level === 'elementary') return '25-2021'
    if (level === 'middle') return '25-2022'
    if (level === 'high') return '25-2031'
    return '25-3099'
  }
  if (/\b(professor|lecturer)\b/.test(t)) return /\bnursing\b/.test(t) ? '25-1072' : '25-1199'

  if (NOT_CLINICIAN.test(t)) return null

  // Nursing. Managers of nurses are health services managers.
  if (/\bnurse manager\b|\b(director|manager)\b.*\bnursing\b|\bnursing (director|manager|supervisor)\b|\bchief nursing\b/.test(t)) return '11-9111'
  if (/\bnurse midwife\b|\bcnm\b/.test(t)) return '29-1161'
  if (/\bnurse practitioner\b|\baprn\b|\barpn\b|\bnp\b|\bfnp\b|\bpmhnp\b|\bapp\b|\badvanced practice provider\b/.test(t)) return '29-1171'
  if (/\bsurgical (first )?assist(ant)?\b/.test(t)) return '29-9093'
  if (/\bphysician assistant\b|\bpa-c\b|\bpa\b/.test(t)) return '29-1071'
  if (/\bcrna\b|\bnurse anesthetist\b/.test(t)) return '29-1151'
  if (/\blpn\b|\blicensed practical nurse\b|\blvn\b/.test(t)) return '29-2061'
  if (/\b(rn|registered nurse|bsn)\b/.test(t) || /\bnurse\b/.test(t) && !/\b(assistant|aide|tech|technician)\b/.test(t)) return '29-1141'

  // Other clinicians.
  if (/\bphysician assistant\b|\bpa-c\b/.test(t)) return '29-1071'
  if (/\bpharmacist\b/.test(t)) return '29-1051'
  if (/\bdietitian\b|\bnutritionist\b/.test(t)) return '29-1031'
  if (/\bphysical therapist\b/.test(t) && !/\bassistant\b/.test(t)) return '29-1123'
  if (/\boccupational therapist\b/.test(t) && !/\bassistant\b/.test(t)) return '29-1122'
  if (/\bspeech[- ]language pathologist\b|\bslp\b/.test(t)) return '29-1127'
  if (/\brespiratory therapist\b/.test(t)) return '29-1126'
  if (/\baudiologist\b/.test(t)) return '29-1181'
  if (/\bsonographer\b|\bultrasound tech/.test(t)) return '29-2032'
  if (/\bmri tech/.test(t)) return '29-2035'
  if (/\bradiolog(ic|y|ical) tech|\bradiographer\b|\bx-ray tech/.test(t)) return '29-2034'
  if (/\bmedical (laboratory|lab) (scientist|technologist)\b|\bclinical lab(oratory)? scientist\b|\bmedical technologist\b/.test(t)) return '29-2010'
  if (/\bdental hygienist\b/.test(t)) return '29-1292'
  if (/\bdentist\b/.test(t)) return '29-1021'
  if (/\bveterinarian\b|\bdvm\b/.test(t)) return '29-1131'
  if (/\bpsychologist\b/.test(t)) return '19-3033'

  // Physicians, by specialty where the title says it.
  if (/\bphysician\b|\bhospitalist\b|\bsurgeon\b|\b(psychiatrist|anesthesiologist|cardiologist|oncologist|pediatrician|radiologist|neurologist|dermatologist|obgyn|ob\/gyn|ob-gyn)\b/.test(t)) {
    if (/\bpsychiatr/.test(t)) return '29-1223'
    if (/\banesthesiolog/.test(t)) return '29-1211'
    if (/\bcardiolog/.test(t)) return '29-1212'
    if (/\bdermatolog/.test(t)) return '29-1213'
    if (/\bemergency\b/.test(t)) return '29-1214'
    if (/\bradiolog/.test(t)) return '29-1224'
    if (/\bneurolog/.test(t)) return '29-1217'
    if (/\bob\s?\/?-?gyn|\bobstetric|\bgynecolog/.test(t)) return '29-1218'
    if (/\bpediatric|\bpediatrician\b/.test(t)) return '29-1221'
    if (/\bfamily medicine\b|\bprimary care\b|\bfamily practice\b/.test(t)) return '29-1215'
    if (/\bhospitalist\b|\binternal medicine\b|\binternist\b/.test(t)) return '29-1216'
    if (/\bsurgeon\b/.test(t)) return '29-1249'
    return '29-1229'
  }

  // Social work and counseling.
  if (/\bsocial worker\b|\blcsw\b|\bmsw\b/.test(t)) return /\b(hospital|medical|clinical|health|hospice|oncology|dialysis)\b/.test(t) ? '21-1022' : /\b(school|child|family|youth)\b/.test(t) ? '21-1021' : '21-1029'
  if (/\b(mental health|behavioral health|substance|addiction|lpcc?|lmft)\b.*\b(counselor|therapist|clinician)\b|\b(counselor|therapist|clinician)\b.*\b(mental health|behavioral health|lpcc?|lmft)\b/.test(t)) return '21-1018'
  return null
}

export function rulePick(raw: string): SocPick | null {
  const soc6 = ruleSoc(raw)
  const occ = soc6 ? BLS[soc6] : undefined
  if (!soc6 || !occ) return null
  return { socCode: `${soc6}.00`, socTitle: occ.t.charAt(0).toUpperCase() + occ.t.slice(1), how: 'rule' }
}

/** The occupation for a job title: a rule, then the matcher's EXACT, then its best clear FUZZY. Null when unsure. */
export function classifyJobTitle(index: TitleIndex, raw: string): SocPick | null {
  if (!raw || !raw.trim()) return null
  const rule = rulePick(raw)
  if (rule) return rule
  let fuzzy: { socCode: string; title: string; score: number } | null = null
  for (const v of titleVariants(raw)) {
    const m = matchTitle(index, v, 3)
    if (m.kind === 'EXACT') return { socCode: m.socCode, socTitle: m.title, how: 'exact' }
    if (m.kind === 'FUZZY' && (!fuzzy || m.score > fuzzy.score)) fuzzy = m
  }
  return fuzzy ? { socCode: fuzzy.socCode, socTitle: fuzzy.title, how: 'fuzzy' } : null
}

// ── The fill ─────────────────────────────────────────────────────────────

/** States read first, so the One Louisville region (Kentucky and southern Indiana) is placed in the first run. */
export const SOC_FILL_FIRST_STATES = ['KY', 'IN']
/** Rows placed or stamped a run. Every placed row stamps factsChangedAt, and the board's change scans cap at 250k. */
export const SOC_FILL_MAX_ROWS = 60_000
const PAGE = 2_000

export interface SocFillStats {
  read: number
  placed: number
  byRule: number
  byExact: number
  byFuzzy: number
  unplaced: number
  stoppedBy: 'done' | 'max_rows' | 'deadline'
}

interface Row { id: string; title: string }

type Pass = { states: string[] } | 'all_states' | 'no_state'

async function readPage(pass: Pass, afterState: string, afterId: string): Promise<(Row & { locationState: string | null })[]> {
  // Reads the partial index "ExclusiveJobPosting_soc_unchecked_idx" (locationState, id) in its own order: id and title only,
  // a page at a time. Rows with no state sort apart (NULL), so they get their own pass by id.
  const where = Prisma.sql`"socCode" IS NULL AND "socCheckedAt" IS NULL AND "archivedAt" IS NULL AND status = 'approved'`
  if (pass === 'no_state') {
    return prisma.$queryRaw`
      SELECT id, title, "locationState" FROM "ExclusiveJobPosting"
      WHERE ${where} AND "locationState" IS NULL AND id > ${afterId}
      ORDER BY "locationState", id LIMIT ${PAGE}`
  }
  const states = pass === 'all_states' ? Prisma.empty : Prisma.sql`AND "locationState" = ANY(${pass.states}::text[])`
  return prisma.$queryRaw`
    SELECT id, title, "locationState" FROM "ExclusiveJobPosting"
    WHERE ${where} AND "locationState" IS NOT NULL ${states} AND ("locationState", id) > (${afterState}, ${afterId})
    ORDER BY "locationState", id LIMIT ${PAGE}`
}

async function writePage(placed: { id: string; pick: SocPick }[], unplaced: string[]): Promise<void> {
  if (placed.length > 0) {
    const values = Prisma.join(placed.map((p) => Prisma.sql`(${p.id}, ${p.pick.socCode}, ${p.pick.socTitle})`))
    await prisma.$executeRaw`
      UPDATE "ExclusiveJobPosting" AS j SET "socCode" = v.soc, "socTitle" = v.title
      FROM (VALUES ${values}) AS v(id, soc, title)
      WHERE j.id = v.id AND j."socCode" IS NULL`
  }
  if (unplaced.length > 0) {
    await prisma.$executeRaw`UPDATE "ExclusiveJobPosting" SET "socCheckedAt" = now() WHERE id = ANY(${unplaced}::text[]) AND "socCode" IS NULL`
  }
}

/** One run: the first states, then the rest, until the work list is empty, the row cap or the deadline. */
export async function fillMissingSoc(index: TitleIndex, opts: { deadline: number; maxRows?: number }): Promise<SocFillStats> {
  const maxRows = opts.maxRows ?? SOC_FILL_MAX_ROWS
  const stats: SocFillStats = { read: 0, placed: 0, byRule: 0, byExact: 0, byFuzzy: 0, unplaced: 0, stoppedBy: 'done' }
  const memo = new Map<string, SocPick | null>()
  for (const pass of [{ states: SOC_FILL_FIRST_STATES }, 'all_states', 'no_state'] as Pass[]) {
    let afterState = ''
    let afterId = ''
    for (;;) {
      if (stats.read >= maxRows) { stats.stoppedBy = 'max_rows'; return stats }
      if (Date.now() > opts.deadline) { stats.stoppedBy = 'deadline'; return stats }
      const rows = await readPage(pass, afterState, afterId)
      if (rows.length === 0) break
      const placed: { id: string; pick: SocPick }[] = []
      const unplaced: string[] = []
      for (const r of rows) {
        const key = r.title.trim().toLowerCase()
        let pick = memo.get(key)
        if (pick === undefined) {
          pick = classifyJobTitle(index, r.title)
          memo.set(key, pick)
        }
        if (pick) {
          placed.push({ id: r.id, pick })
          if (pick.how === 'rule') stats.byRule++
          else if (pick.how === 'exact') stats.byExact++
          else stats.byFuzzy++
        } else unplaced.push(r.id)
      }
      await writePage(placed, unplaced)
      stats.read += rows.length
      stats.placed += placed.length
      stats.unplaced += unplaced.length
      const last = rows[rows.length - 1]
      afterState = last.locationState ?? ''
      afterId = last.id
      if (rows.length < PAGE) break
    }
  }
  return stats
}
