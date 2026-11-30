/**
 * Repairs grant and funder amounts stored without their units (see amount-repair.ts). Owner approved 2026-11-30.
 *
 *   npx tsx scripts/crm/repair-amounts.ts                 dry run against the database
 *   npx tsx scripts/crm/repair-amounts.ts --commit        writes, and saves the old values as restore SQL
 *   npx tsx scripts/crm/repair-amounts.ts --from opps.json profiles.json --sql out.sql
 *                                                         offline: rows exported as JSON in, UPDATE SQL out
 *
 * Source texts, most trusted first: the program's own "Award Amount" cell in the import CSVs under docs/funding (matched
 * by the title the importer built, "<Organization> — <Opportunity>"), then the funder's checkSizeNote. Reads only rows
 * with a value from 1 to 999 (~600 narrow rows).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { toRows } from './parse'
import { repairAmounts } from './amount-repair'

type Opp = { id: string; title: string; mn: number | null; mx: number | null; note: string | null }
type Prof = { id: string; mn: number | null; mx: number | null; note: string | null }

function csvFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? csvFiles(p) : f.endsWith('.csv') ? [p] : []
  })
}

/** title (lower case) → Award Amount text, from every import CSV in the repo. */
export function awardTextByTitle(root = process.cwd()): Map<string, string> {
  const out = new Map<string, string>()
  for (const f of csvFiles(join(root, 'docs/funding'))) {
    for (const r of toRows(readFileSync(f, 'utf8'))) {
      const org = r.get('Organization'); const prog = r.get('Opportunity'); const amt = r.get('Award Amount')
      if (org && prog && amt) out.set(`${org} — ${prog}`.slice(0, 180).toLowerCase(), amt)
    }
  }
  return out
}

const n = (v: unknown) => (v == null ? null : Number(v))
const lit = (v: number | null) => (v == null ? 'NULL' : String(Math.round(v)))
const id = (s: string) => `'${s.replace(/[^A-Za-z0-9_-]/g, '')}'`

export function plan(opps: Opp[], profs: Prof[], csv: Map<string, string>) {
  const oppFixes = opps.map((o) => ({ o, fix: repairAmounts({ min: n(o.mn), max: n(o.mx) }, [csv.get(o.title.toLowerCase()), o.note]) }))
  const profFixes = profs.map((p) => ({ p, fix: repairAmounts({ min: n(p.mn), max: n(p.mx) }, [p.note]) }))
  const sql = [
    ...oppFixes.map(({ o, fix }) => `UPDATE "CrmOpportunity" SET "amountUsdMin" = ${lit(fix.min)}, "amountUsdMax" = ${lit(fix.max)} WHERE id = ${id(o.id)};`),
    ...profFixes.map(({ p, fix }) => `UPDATE "CrmInvestorProfile" SET "checkSizeMinUsd" = ${lit(fix.min)}, "checkSizeMaxUsd" = ${lit(fix.max)} WHERE id = ${id(p.id)};`),
  ]
  const restore = [
    ...opps.map((o) => `UPDATE "CrmOpportunity" SET "amountUsdMin" = ${lit(n(o.mn))}, "amountUsdMax" = ${lit(n(o.mx))} WHERE id = ${id(o.id)};`),
    ...profs.map((p) => `UPDATE "CrmInvestorProfile" SET "checkSizeMinUsd" = ${lit(n(p.mn))}, "checkSizeMaxUsd" = ${lit(n(p.mx))} WHERE id = ${id(p.id)};`),
  ]
  return { oppFixes, profFixes, sql, restore }
}

function report(p: ReturnType<typeof plan>) {
  const c = (xs: { fix: { how: string } }[], how: string) => xs.filter((x) => x.fix.how === how).length
  console.log(`opportunities ${p.oppFixes.length}: re-read ${c(p.oppFixes, 'REPARSED')}, cleared ${c(p.oppFixes, 'CLEARED')}`)
  console.log(`funder profiles ${p.profFixes.length}: re-read ${c(p.profFixes, 'REPARSED')}, cleared ${c(p.profFixes, 'CLEARED')}`)
  for (const { o, fix } of p.oppFixes.slice(0, 25)) console.log(`  ${fix.how.padEnd(8)} ${String(o.mn)}–${String(o.mx)} → ${String(fix.min)}–${String(fix.max)}  ${o.title.slice(0, 70)}`)
}

async function main() {
  const fromIdx = process.argv.indexOf('--from')
  if (fromIdx >= 0) {
    const opps = JSON.parse(readFileSync(process.argv[fromIdx + 1], 'utf8')) as Opp[]
    const profs = JSON.parse(readFileSync(process.argv[fromIdx + 2], 'utf8')) as Prof[]
    const p = plan(opps, profs, awardTextByTitle())
    report(p)
    const out = process.argv[process.argv.indexOf('--sql') + 1]
    writeFileSync(out, p.sql.join('\n'))
    writeFileSync(out.replace(/\.sql$/, '') + '-restore.sql', p.restore.join('\n'))
    return
  }
  const prisma = new PrismaClient()
  const opps = (await prisma.$queryRaw<Opp[]>`
    SELECT o.id, o.title, o."amountUsdMin" mn, o."amountUsdMax" mx, ip."checkSizeNote" note
      FROM "CrmOpportunity" o LEFT JOIN "CrmInvestorProfile" ip ON ip."orgId" = o."orgId"
     WHERE o."amountUsdMax" BETWEEN 1 AND 999 OR o."amountUsdMin" BETWEEN 1 AND 999`)
  const profs = await prisma.$queryRaw<Prof[]>`
    SELECT id, "checkSizeNote" note, "checkSizeMinUsd" mn, "checkSizeMaxUsd" mx FROM "CrmInvestorProfile"
     WHERE "checkSizeMaxUsd" BETWEEN 1 AND 999 OR "checkSizeMinUsd" BETWEEN 1 AND 999`
  const p = plan(opps, profs, awardTextByTitle())
  report(p)
  if (process.argv.includes('--commit')) {
    writeFileSync(`prisma/manual/amount-repair-restore-${new Date().toISOString().slice(0, 10)}.sql`, p.restore.join('\n'))
    for (const s of p.sql) await prisma.$executeRawUnsafe(s)
    console.log('Done. Restore SQL saved in prisma/manual.')
  }
  await prisma.$disconnect()
}
if (process.argv[1]?.endsWith('repair-amounts.ts')) main()
