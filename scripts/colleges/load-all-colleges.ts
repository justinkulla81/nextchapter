/**
 * Adds the colleges LocalCollege left out (community, technical and other two-year colleges, and four-year colleges that
 * mostly award associate's degrees) so the prospect ranking covers every degree-granting college. Owner, 2026-12-20:
 * "include all colleges, grad schools, community colleges". Graduate-only schools were already in from IPEDS.
 *
 * Reads the College Scorecard institution file (MERGED<year>_PP.csv, ed-public-download.scorecard.network), our
 * CollegeProfile facts for the same UNITIDs (county, president, phone, enrollment) and the Census county list
 * (www2.census.gov/geo/docs/reference/codes2020/national_county2020.txt), and writes INSERT … ON CONFLICT DO NOTHING
 * statements, so a college already in the table is never changed. Branch campuses Scorecard rolls into their main
 * campus (no highest degree) and certificate-only schools are left out.
 *
 *   npx tsx scripts/colleges/load-all-colleges.ts --scorecard MERGED2023_24_PP.csv --profiles profiles.json \
 *     --counties national_county2020.txt --existing ids.json --sql-out add-colleges.sql
 */
import { readFileSync, writeFileSync } from 'fs'
import { csvFields } from '../workforce/load-colleges'
import { countyKey } from '../../src/lib/workforce/places'

type Profile = { unitid: string; countyFips: string | null; presidentName: string | null; presidentTitle: string | null; phone: string | null; enrollment: number | null; website: string | null }

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined }
const sq = (v: string | number | null | undefined) => (v == null || v === '' ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)

const phoneOf = (raw: string | null) => { const d = (raw ?? '').replace(/\D/g, ''); return d.length >= 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6, 10)}${d.length > 10 ? ` x${d.slice(10)}` : ''}` : raw?.trim() || null }
/** IPEDS INSTSIZE from total enrollment. */
export const sizeOf = (n: number | null): number | null => (n == null || !(n > 0) ? null : n < 1000 ? 1 : n < 5000 ? 2 : n < 10000 ? 3 : n < 20000 ? 4 : 5)
/** IPEDS SECTOR from Scorecard's level (1 four-year, 2 two-year, 3 under two years) and control (1 public, 2 nonprofit, 3 for-profit). */
export const sectorOf = (level: number, control: number): number | null => (level >= 1 && level <= 3 && control >= 1 && control <= 3 ? (level - 1) * 3 + control : null)

function main() {
  const existing = new Set<string>(JSON.parse(readFileSync(arg('existing')!, 'utf8')))
  const profiles = new Map<string, Profile>((JSON.parse(readFileSync(arg('profiles')!, 'utf8')) as Profile[]).map((p) => [p.unitid, p]))
  const counties = new Map<string, string>()
  for (const line of readFileSync(arg('counties')!, 'utf8').split(/\r?\n/).slice(1)) {
    const f = line.split('|')
    if (f.length > 4) counties.set(f[1] + f[2], f[4])
  }
  const text = readFileSync(arg('scorecard')!, 'utf8').replace(/^\uFEFF/, '')
  const [header, ...lines] = text.split(/\r?\n/).filter((l) => l.trim())
  const col = Object.fromEntries(csvFields(header).map((h, i) => [h.trim(), i]))
  const num = (c: string[], k: string) => { const n = Number(c[col[k]]); return Number.isFinite(n) ? n : null }
  const values: string[] = []
  for (const c of lines.map(csvFields)) {
    const id = c[col.UNITID]
    if (existing.has(id) || c[col.CURROPER] !== '1' || !['2', '3', '4'].includes(c[col.HIGHDEG])) continue
    const p = profiles.get(id)
    const fips = p?.countyFips && /^\d{4,5}$/.test(p.countyFips) ? p.countyFips.padStart(5, '0') : null
    const county = fips ? counties.get(fips) : undefined
    const url = (c[col.INSTURL] || p?.website || '').trim()
    const carnegie = num(c, 'CCBASIC')
    values.push(`(${[
      sq(id), sq(c[col.INSTNM].trim()), sq(c[col.STABBR]), sq(c[col.CITY] || null), sq(c[col.ZIP]?.slice(0, 5) || null), sq(fips),
      sq(county ? countyKey(county) : null), sq(phoneOf(p?.phone ?? null)), sq(url ? (/^https?:\/\//i.test(url) ? url : `https://${url}`) : null),
      sq(p?.presidentName ?? null), sq(p?.presidentTitle ?? null), sq(sectorOf(num(c, 'ICLEVEL') ?? 0, num(c, 'CONTROL') ?? 0)),
      sq(sizeOf(p?.enrollment ?? num(c, 'UGDS'))), sq(carnegie != null && carnegie > 0 ? carnegie : null),
    ].join(', ')})`)
  }
  const cols = '"id", "name", "state", "city", "zip", "countyFips", "countyKey", "phone", "website", "chiefName", "chiefTitle", "sector", "size", "carnegie"'
  const out: string[] = []
  for (let i = 0; i < values.length; i += 500) {
    out.push(`INSERT INTO "LocalCollege" (${cols}) VALUES\n${values.slice(i, i + 500).join(',\n')}\nON CONFLICT ("id") DO NOTHING;`)
  }
  writeFileSync(arg('sql-out')!, out.join('\n'))
  console.log(`${values.length} colleges to add`)
}
if (process.argv[1]?.includes('load-all-colleges')) main()
