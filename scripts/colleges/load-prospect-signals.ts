/**
 * Loads prospect signals for every ranked college (LocalCollege) into CollegeSignal, for the weekly college
 * ranking (src/lib/workforce/college-rank.ts). All sources are free public data; no API keys, no LLM cost.
 *
 *   AI_GRANT          NSF awards since 2024 that NSF codes as AI or that mention AI (one row per college, the awards in
 *                     detail), plus multi-school AI grant lists (Lilly Endowment AIHE, Gates, ED FIPSE) and researched grants
 *   AI_PARTNERSHIP    corporate AI-education programs (Google AI for Education Accelerator, OpenAI NextGenAI, Anthropic)
 *   ENROLLMENT_CHANGE undergraduate enrollment 2018-19 to 2023-24, College Scorecard (value = fractional change)
 *   OPERATING_DEFICIT IPEDS revenue below expenses (CollegeProfile, value = deficit / expenses)
 *   LIFETIME_CAREER, CAREER_GUARANTEE, PROGRAM_CUTS, LEADERSHIP_CHANGE  researched facts (scripts/colleges/data/*.json)
 *   COMPETITOR_CUSTOMER  named customer of a product sold to college career or alumni offices (ProductCompetitor.customers)
 *   OES_LEARNING_HOUSE   partner school of The Learning House (Wiley) or OES (Online Education Services, Australia; no US
 *                        partners found as of 2026-12): Daniel Kalef worked at both, so he may know people there
 *   OPM_PARTNER          worked with another online program manager (2U, Academic Partnerships, Everspring, Noodle, ...)
 *   INNOVATION_MEMBER    University Innovation Alliance, C-BEN, ASU+GSV insights board, lifelong-learning commitments
 *   CONFERENCE_PRESENCE  presented or exhibited at a higher-ed conference (UPCEA, ASU+GSV, CASE, AASCU, OLC, CIC)
 *   ALUMNI_ON_NEXTCHAPTER  real registered NextChapter candidates (no sample or test accounts) who list the school (value = how many)
 *   ENTREPRENEURSHIP     an entrepreneurship program or center (CollegeProfile notes)
 *
 * Inputs (download first; see the session notes in the PR):
 *   --nsf <file>     JSON array of NSF awards (api.nsf.gov/services/v1/awards.json, keyword AI terms, dateStart 01/01/2024)
 *   --enroll <file>  JSON {unitid: {ug2018, ug2023}} from Scorecard MERGED2018_19_PP.csv and MERGED2023_24_PP.csv (UGDS)
 *   --lists <file>   JSON array {list, school, state, amount, date, sourceUrl, verified}
 *   --research <file> JSON {signals: [{school, state, kind, label, amount?, url, date, verified}]}
 *   --market <file>  JSON array {kind, list, school, state, url, date, verified, label, detail?, unitid?, value?}
 *                    (scripts/colleges/data/market-signals-2026-12.json)
 *   --candidates <file>  the same shape, kind ALUMNI_ON_NEXTCHAPTER: schools that real registered candidates list, from
 *                    EducationEntry joined to CandidateProfile (no isSampleData, no example.com or test addresses)
 *
 *   node --conditions=react-server --import tsx scripts/colleges/load-prospect-signals.ts --nsf f --enroll f --lists f --research f --deficit [--apply]
 *
 * Where the database is not reachable directly (a cloud session), pass --colleges <file> (JSON array of
 * {id, name, state, city, revenue, expenses, dataYear}, LocalCollege joined to CollegeProfile) and --sql-out <file>:
 * the script then reads nothing from the database and writes the same DELETE and INSERT statements to that file,
 * in chunks of 500 rows, to run through the Supabase connector.
 *
 * Dry run unless --apply. Reads LocalCollege (~3.9k narrow rows) and CollegeProfile (~4k narrow rows) once a run.
 * A re-run replaces the rows of each source it was given, so derived rows never go stale.
 */
import { readFileSync, writeFileSync } from 'fs'
import { randomUUID } from 'crypto'
import { prisma } from '@/lib/prisma'

type Signal = {
  collegeId: string; kind: string; sourceKey: string; label: string
  amount?: number | null; value?: number | null; signalDate?: Date | null; sourceUrl?: string | null; detail?: unknown; verified: boolean
}

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const apply = process.argv.includes('--apply')

/** "The University of Michigan-Ann Arbor" → "university of michigan ann arbor". */
export function normCollege(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/\bst\.?\s/g, 'saint ').replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(the|inc|main campus|campus|at|trustees of|president and fellows of|corporation)\b/g, ' ').replace(/\s+/g, ' ').trim()
}

function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null
  const us = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)
  if (us) return new Date(Date.UTC(+us[3], +us[1] - 1, +us[2]))
  const iso = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s)
  if (iso) return new Date(Date.UTC(+iso[1], (iso[2] ? +iso[2] : 1) - 1, iso[3] ? +iso[3] : 1))
  return null
}

/** Flagship and short names that published lists use. Systems (a whole state system) are left unmatched on purpose. */
const ALIASES: Record<string, string> = {
  'University of Michigan': 'University of Michigan-Ann Arbor', 'the University of Michigan': 'University of Michigan-Ann Arbor',
  'UC Riverside': 'University of California-Riverside', 'Caltech': 'California Institute of Technology',
  'Texas A&M University': 'Texas A & M University-College Station', 'University of Pittsburgh': 'University of Pittsburgh-Pittsburgh Campus',
  'William Marsh Rice University': 'Rice University', 'Pennsylvania State Univ University Park': 'Pennsylvania State University-Main Campus',
  'Georgia Tech Research Corporation': 'Georgia Institute of Technology-Main Campus', 'Georgia Tech': 'Georgia Institute of Technology-Main Campus',
  // Short names that market lists use for the main campus (2026-12-20).
  'Arizona State University': 'Arizona State University Campus Immersion',
  'Penn State University': 'Pennsylvania State University-Main Campus',
  'Penn State': 'Pennsylvania State University-Main Campus',
  'University of Washington': 'University of Washington-Seattle Campus',
  'MIT': 'Massachusetts Institute of Technology',
  'MIT Sloan School of Management': 'Massachusetts Institute of Technology',
  'Rutgers University': 'Rutgers University-New Brunswick',
  'Virginia Tech': 'Virginia Polytechnic Institute and State University',
  'University of South Carolina': 'University of South Carolina-Columbia',
  'Louisiana State University': 'Louisiana State University and Agricultural & Mechanical College',
  'LSU': 'Louisiana State University and Agricultural & Mechanical College',
  'University of Connecticut (UConn)': 'University of Connecticut',
  'UConn': 'University of Connecticut',
  'Kent State University': 'Kent State University at Kent',
  'University of Maryland': 'University of Maryland-College Park',
  'University of Illinois': 'University of Illinois Urbana-Champaign',
  'University of Massachusetts': 'University of Massachusetts-Amherst',
  'University of Nebraska': 'University of Nebraska-Lincoln',
  'University of Minnesota': 'University of Minnesota-Twin Cities',
  'University of Missouri': 'University of Missouri-Columbia',
  'University of Oklahoma': 'University of Oklahoma-Norman Campus',
  'Indiana University': 'Indiana University-Bloomington',
  'Colorado State University': 'Colorado State University-Fort Collins',
  'Embry-Riddle Aeronautical University': 'Embry-Riddle Aeronautical University-Daytona Beach',
  'UNC Charlotte': 'University of North Carolina at Charlotte',
  'Miami University': 'Miami University-Oxford',
  'Tulane University': 'Tulane University of Louisiana',
  'Johnson & Wales University': 'Johnson & Wales University-Providence',
  'North Carolina State University': 'North Carolina State University at Raleigh',
  'North Carolina Agricultural & Technical State University': 'North Carolina A & T State University',
  'SUNY at Albany': 'University at Albany',
  'Columbia University': 'Columbia University in the City of New York',
  'University of Berkeley': 'University of California-Berkeley',
  'UC Berkeley Cal Alumni Association': 'University of California-Berkeley',
  'Cal Poly University': 'California Polytechnic State University-San Luis Obispo',
  'Marist College': 'Marist University',
  'Manhattanville College': 'Manhattanville University',
  'West Chester University': 'West Chester University of Pennsylvania',
  'Indiana Wesleyan University': 'Indiana Wesleyan University-Marion',
  'Grace College (Grace Schools)': 'Grace College and Theological Seminary',
  'Thomas Edison State College': 'Thomas Edison State University',
  'Excelsior College': 'Excelsior University',
  'University of Maryland University College': 'University of Maryland Global Campus',
  'University of Maryland Global Campus (UMGC)': 'University of Maryland Global Campus',
  "Saint Joseph's University": "Saint Joseph's University - Philadelphia",
  'Strayer University': 'Strayer University-Global Region',
  'Rasmussen College': 'Rasmussen University-Minnesota',
  'Fairleigh Dickinson University': 'Fairleigh Dickinson University-Metropolitan Campus',
  "D'Youville College": "D'Youville  University",
  'Texas A&M University-Commerce': 'East Texas A&M University',
  'Oakland University (MI)': 'Oakland University',
  'William Paterson University': 'William Paterson University of New Jersey',
  'SUNY Oswego': 'State University of New York at Oswego',
  'San Jacinto College': 'San Jacinto Community College',
  'UNT Health Fort Worth': 'University of North Texas Health Science Center',
  'UNT Health Science Center at Fort Worth': 'University of North Texas Health Science Center',
  'Washington State University Global Campus': 'Washington State University',
  'University of Colorado Denver': 'University of Colorado Denver/Anschutz Medical Campus',
  'UC Davis': 'University of California-Davis',
  'UC San Diego Rady School of Management': 'University of California-San Diego',
  'Kellogg School of Management': 'Northwestern University',
  'NYU Stern School of Business': 'New York University',
  'UVA Darden School of Business': 'University of Virginia-Main Campus',
  'Harvard Kennedy School': 'Harvard University',
  'Columbia Mailman School of Public Health': 'Columbia University in the City of New York',
  'University of California Riverside Extension': 'University of California-Riverside',
}
/** Research foundations and boards that receive awards on a university's behalf. */
const RESEARCH_ARM = /\b(research (corporation|foundation|institute)|board of regents,?|obo|engineering experiment station|agricultural center|health sciences center)\b/gi
const WORD_ALIAS: Record<string, string> = { tech: 'technology', univ: 'university', inst: 'institute' }
const GENERIC_WORDS = new Set(['university', 'college', 'state', 'and', 'for', 'the', 'school', 'institute', 'system', 'main', 'new'])

/** An NSF award is about teaching, learning or the workforce, not only research that uses AI. */
const EDU_AWARD = /\b(literacy|education|educat|curricul|course|teaching|teacher|student|learner|workforce|training|upskill|reskill|career|EducateAI|ExLENT|IUSE|ATE)\b/i

type CollegeRow = { id: string; name: string; state: string; city: string | null; revenue?: number | null; expenses?: number | null; dataYear?: string | null }

const sqlStr = (v: string | null | undefined) => (v == null ? 'NULL' : `'${v.replace(/'/g, "''")}'`)
const sqlNum = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? 'NULL' : String(v))

async function main() {
  const collegesFile = arg('--colleges')
  const sqlOut = arg('--sql-out')
  const colleges: CollegeRow[] = collegesFile
    ? JSON.parse(readFileSync(collegesFile, 'utf8'))
    : await prisma.localCollege.findMany({ select: { id: true, name: true, state: true, city: true } })
  const byKey = new Map<string, string[]>()
  const byName = new Map<string, string[]>()
  for (const c of colleges) {
    const n = normCollege(c.name)
    byKey.set(`${n}|${c.state}`, [...(byKey.get(`${n}|${c.state}`) ?? []), c.id])
    byName.set(n, [...(byName.get(n) ?? []), c.id])
  }
  const cityOf = new Map(colleges.map((c) => [c.id, (c.city ?? '').toLowerCase()]))
  const inState = new Map<string, typeof colleges>()
  for (const c of colleges) inState.set(c.state, [...(inState.get(c.state) ?? []), c])

  /** Exact name in the state; else the one college in the state (same city when given) whose name starts with it;
   * else, given a city, the college there that shares the most distinctive name words (two at least). */
  const match = (school: string, state: string | null, city?: string | null): string | null => {
    const n = normCollege(ALIASES[school] ?? school.replace(RESEARCH_ARM, ' '))
    const r = matchName(n, state, city)
    if (r || !state || !city) return r
    const words = (x: string) => new Set(x.replace(/\b(suny|cuny)\b/g, ' state university of new york ').split(' ').map((w) => WORD_ALIAS[w] ?? w).filter((w) => w.length > 2 && !GENERIC_WORDS.has(w)))
    const want = words(n)
    const here = (inState.get(state) ?? []).filter((c) => cityOf.get(c.id) === city.toLowerCase())
    const scored = here.map((c) => ({ id: c.id, k: [...words(normCollege(c.name))].filter((w) => want.has(w)).length })).sort((a, b) => b.k - a.k)
    return scored[0] && scored[0].k >= 2 && (!scored[1] || scored[1].k < scored[0].k) ? scored[0].id : here.length === 1 && scored[0]?.k >= 1 ? here[0].id : null
  }
  const matchName = (n: string, state: string | null, city?: string | null): string | null => {
    if (state) {
      const exact = byKey.get(`${n}|${state}`)
      if (exact?.length === 1) return exact[0]
      const pre = (inState.get(state) ?? []).filter((c) => { const cn = normCollege(c.name); return cn.startsWith(n + ' ') || n.startsWith(cn + ' ') })
      const inCity = city ? pre.filter((c) => cityOf.get(c.id) === city.toLowerCase()) : pre
      if (inCity.length === 1) return inCity[0].id
      if (pre.length === 1) return pre[0].id
      return null
    }
    const any = byName.get(n)
    return any?.length === 1 ? any[0] : null
  }

  const out: Signal[] = []
  const sources: string[] = []
  const unmatched: Record<string, string[]> = {}
  const miss = (src: string, name: string) => { (unmatched[src] ??= []).push(name) }

  // NSF: one AI_GRANT row per college, its awards in detail.
  const nsfFile = arg('--nsf')
  if (nsfFile) {
    sources.push('nsf')
    type Award = { id: string; title: string; awardeeName: string; awardeeStateCode: string; awardeeCity?: string; fundsObligatedAmt?: string; estimatedTotalAmt?: string; date?: string; dirAbbr?: string; fundProgramName?: string; pdPIName?: string }
    const awards = JSON.parse(readFileSync(nsfFile, 'utf8')) as Award[]
    const per = new Map<string, Award[]>()
    for (const a of awards) {
      const id = match(a.awardeeName, a.awardeeStateCode, a.awardeeCity)
      if (!id) { miss('nsf', `${a.awardeeName} (${a.awardeeStateCode})`); continue }
      per.set(id, [...(per.get(id) ?? []), a])
    }
    for (const [collegeId, list] of per) {
      const amt = (a: Award) => Number(a.estimatedTotalAmt ?? a.fundsObligatedAmt ?? 0) || 0
      const edu = list.filter((a) => a.dirAbbr === 'EDU' || EDU_AWARD.test(a.title))
      const total = list.reduce((s, a) => s + amt(a), 0)
      const top = [...edu.sort((a, b) => amt(b) - amt(a)), ...list.filter((a) => !edu.includes(a)).sort((a, b) => amt(b) - amt(a))].slice(0, 5)
      out.push({
        collegeId, kind: 'AI_GRANT', sourceKey: 'nsf', verified: true,
        label: `${list.length} NSF AI award${list.length === 1 ? '' : 's'} since 2024${edu.length ? `, ${edu.length} for teaching or workforce` : ''}`,
        amount: total, value: edu.length, signalDate: parseDate(list.map((a) => a.date).sort().at(-1)),
        sourceUrl: `https://www.nsf.gov/awardsearch/showAward?AWD_ID=${top[0].id}`,
        detail: { awards: list.length, eduAwards: edu.length, total, top: top.map((a) => ({ id: a.id, title: a.title, amount: amt(a), pi: a.pdPIName ?? null, program: a.fundProgramName ?? null, date: a.date ?? null, edu: edu.includes(a) })) },
      })
    }
  }

  // Multi-school AI grant and partnership lists.
  const listsFile = arg('--lists')
  if (listsFile) {
    sources.push('list:')
    const rows = JSON.parse(readFileSync(listsFile, 'utf8')) as { list: string; school: string; state: string | null; amount: number | null; date: string | null; sourceUrl: string; verified: boolean }[]
    const partnership = /google|openai|anthropic|microsoft|aws|accelerator|consortium|claude/i
    for (const r of rows) {
      const id = match(r.school, r.state)
      if (!id) { miss('lists', `${r.school} (${r.state ?? '?'}) — ${r.list}`); continue }
      const isGrant = !partnership.test(r.list) || /grant/i.test(r.list)
      out.push({
        collegeId: id, kind: isGrant ? 'AI_GRANT' : 'AI_PARTNERSHIP', sourceKey: `list:${r.list}`, verified: !!r.verified,
        label: `${r.list}${r.amount ? ` ($${Math.round(r.amount).toLocaleString()})` : ''}`,
        amount: r.amount, signalDate: parseDate(r.date), sourceUrl: r.sourceUrl,
        detail: { lilly: /lilly/i.test(r.list) },
      })
    }
  }

  // Researched facts.
  const researchFile = arg('--research')
  if (researchFile) {
    sources.push('research:')
    const { signals } = JSON.parse(readFileSync(researchFile, 'utf8')) as { signals: { school: string; state: string; kind: string; label: string; amount?: number; url: string; date: string; verified: boolean }[] }
    for (const s of signals) {
      const id = match(s.school, s.state)
      if (!id) { miss('research', `${s.school} (${s.state})`); continue }
      out.push({ collegeId: id, kind: s.kind, sourceKey: `research:${s.url}`, label: s.label, amount: s.amount ?? null, signalDate: parseDate(s.date), sourceUrl: s.url, verified: s.verified })
    }
  }

  // Market signals (owner, 2026-12-20): buyers of similar products, OES and Learning House partners, other OPM
  // partners, reinvention memberships, conference presence, our own job seekers who list the school, entrepreneurship.
  // Real candidates come from the database (--candidates, never committed: it is our own users' data).
  for (const [flag, prefix] of [['--market', 'market'], ['--candidates', 'candidates']] as const) {
  const marketFile = arg(flag)
  if (marketFile) {
    sources.push(`${prefix}:`)
    const rows = JSON.parse(readFileSync(marketFile, 'utf8')) as { kind: string; list: string; school: string | null; state: string | null; url: string | null; date: string | null; verified: boolean; label: string; detail?: Record<string, unknown> | null; unitid?: string | null; value?: number | null }[]
    const known = new Set(colleges.map((c) => c.id))
    for (const r of rows) {
      const id = r.unitid && known.has(r.unitid) ? r.unitid : r.school ? match(r.school, r.state) : null
      if (!id) { miss(`market ${r.kind}`, `${r.school} (${r.state ?? '?'}) — ${r.list}`); continue }
      out.push({
        collegeId: id, kind: r.kind, sourceKey: `${prefix}:${r.kind}:${r.list}`, label: r.label, amount: null, value: r.value ?? null,
        signalDate: parseDate(r.date), sourceUrl: r.url ?? null, verified: !!r.verified, detail: r.detail ?? null,
      })
    }
  }
  }

  // Enrollment change, College Scorecard UGDS.
  const enrollFile = arg('--enroll')
  if (enrollFile) {
    sources.push('scorecard')
    const enroll = JSON.parse(readFileSync(enrollFile, 'utf8')) as Record<string, { ug2018: number | null; ug2023: number | null }>
    for (const c of colleges) {
      const e = enroll[c.id]
      if (!e?.ug2018 || !e.ug2023 || e.ug2018 < 200) continue
      const change = (e.ug2023 - e.ug2018) / e.ug2018
      out.push({
        collegeId: c.id, kind: 'ENROLLMENT_CHANGE', sourceKey: 'scorecard', verified: true, value: Math.round(change * 1000) / 1000,
        label: `Undergraduates ${change >= 0 ? '+' : ''}${Math.round(change * 100)}%, ${Math.round(e.ug2018).toLocaleString()} to ${Math.round(e.ug2023).toLocaleString()} (2018-19 to 2023-24)`,
        sourceUrl: `https://collegescorecard.ed.gov/school/?${c.id}`, detail: e,
      })
    }
  }

  // Operating deficit, IPEDS finance in CollegeProfile.
  if (process.argv.includes('--deficit')) {
    sources.push('ipeds')
    const fin = collegesFile
      ? colleges.filter((c) => c.revenue != null && c.expenses != null).map((c) => ({ unitid: c.id, revenue: c.revenue!, expenses: c.expenses!, dataYear: c.dataYear ?? null }))
      : await prisma.collegeProfile.findMany({ where: { revenue: { not: null }, expenses: { not: null } }, select: { unitid: true, revenue: true, expenses: true, dataYear: true } })
    const ids = new Set(colleges.map((c) => c.id))
    for (const f of fin) {
      if (!ids.has(f.unitid) || !f.expenses || f.revenue == null) continue
      const gap = (f.expenses - f.revenue) / f.expenses
      if (gap < 0.02) continue
      out.push({
        collegeId: f.unitid, kind: 'OPERATING_DEFICIT', sourceKey: 'ipeds', verified: true, value: Math.round(gap * 1000) / 1000,
        amount: f.expenses - f.revenue,
        label: `Expenses ${Math.round(gap * 100)}% above revenue ($${((f.expenses - f.revenue) / 1e6).toFixed(1)}M), ${f.dataYear?.split(' / ')[0] ?? 'IPEDS'}`,
        sourceUrl: `https://nces.ed.gov/collegenavigator/?id=${f.unitid}`,
      })
    }
  }

  const count: Record<string, number> = {}
  for (const s of out) count[`${s.kind} ${s.sourceKey.split(':')[0]}`] = (count[`${s.kind} ${s.sourceKey.split(':')[0]}`] ?? 0) + 1
  console.log('signals', out.length, count)
  console.log('colleges with a signal', new Set(out.map((s) => s.collegeId)).size, 'of', colleges.length)
  for (const [k, v] of Object.entries(unmatched)) console.log(`unmatched ${k}: ${v.length}`, k === 'nsf' ? [...new Set(v)].slice(0, 15) : v)
  const dedup0 = [...new Map(out.map((s) => [`${s.collegeId}|${s.kind}|${s.sourceKey}`, s])).values()]
  if (sqlOut) {
    const stmts: string[] = sources.map((src) => `DELETE FROM "CollegeSignal" WHERE "sourceKey" LIKE ${sqlStr(src.endsWith(':') ? `${src}%` : src)};`)
    for (let i = 0; i < dedup0.length; i += 500) {
      const vals = dedup0.slice(i, i + 500).map((s) => `(${[sqlStr(randomUUID()), sqlStr(s.collegeId), sqlStr(s.kind), sqlStr(s.sourceKey), sqlStr(s.label), sqlNum(s.amount), sqlNum(s.value),
        s.signalDate ? sqlStr(s.signalDate.toISOString()) : 'NULL', sqlStr(s.sourceUrl), s.detail == null ? 'NULL' : `${sqlStr(JSON.stringify(s.detail))}::jsonb`, s.verified ? 'true' : 'false', 'now()'].join(',')})`)
      stmts.push(`INSERT INTO "CollegeSignal" ("id","collegeId","kind","sourceKey","label","amount","value","signalDate","sourceUrl","detail","verified","updatedAt") VALUES\n${vals.join(',\n')}\nON CONFLICT ("collegeId","kind","sourceKey") DO NOTHING;`)
    }
    writeFileSync(sqlOut, stmts.join('\n-- chunk\n'))
    console.log('wrote', stmts.length, 'statements to', sqlOut)
    return
  }
  if (!apply) { console.log('dry run; pass --apply to write'); return }

  // Replace each source's rows, then insert, 500 a statement.
  for (const src of sources) {
    const like = src.endsWith(':') ? `${src}%` : src
    await prisma.$executeRaw`DELETE FROM "CollegeSignal" WHERE "sourceKey" LIKE ${like}`
  }
  const dedup = new Map(out.map((s) => [`${s.collegeId}|${s.kind}|${s.sourceKey}`, s]))
  const rows = [...dedup.values()]
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500)
    await prisma.$executeRaw`
      INSERT INTO "CollegeSignal" ("id","collegeId","kind","sourceKey","label","amount","value","signalDate","sourceUrl","detail","verified","updatedAt")
      SELECT * FROM unnest(
        ${chunk.map(() => randomUUID())}::text[], ${chunk.map((s) => s.collegeId)}::text[], ${chunk.map((s) => s.kind)}::text[],
        ${chunk.map((s) => s.sourceKey)}::text[], ${chunk.map((s) => s.label)}::text[], ${chunk.map((s) => s.amount ?? null)}::float8[],
        ${chunk.map((s) => s.value ?? null)}::float8[], ${chunk.map((s) => s.signalDate ?? null)}::timestamp[],
        ${chunk.map((s) => s.sourceUrl ?? null)}::text[], ${chunk.map((s) => (s.detail == null ? null : JSON.stringify(s.detail)))}::jsonb[],
        ${chunk.map((s) => s.verified)}::boolean[], ${chunk.map(() => new Date())}::timestamp[])
      ON CONFLICT ("collegeId","kind","sourceKey") DO UPDATE SET "label" = EXCLUDED."label", "amount" = EXCLUDED."amount", "value" = EXCLUDED."value",
        "signalDate" = EXCLUDED."signalDate", "sourceUrl" = EXCLUDED."sourceUrl", "detail" = EXCLUDED."detail", "verified" = EXCLUDED."verified", "updatedAt" = EXCLUDED."updatedAt"`
  }
  console.log('written', rows.length)
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1) })
