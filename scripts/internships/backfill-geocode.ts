// One-off: fill InternshipPosting.locationCity and cbsaCode from the location text (src/lib/internships/geocode.ts).
// Run after prisma/manual/internship-posting-geocode.sql. Reads id + location of rows not yet filled (~5,900 x ~60 B, ~350 KB),
// writes one UPDATE per (city, cbsa) group. Safe to repeat. Usage: npx tsx scripts/internships/backfill-geocode.ts [--dry]
import { PrismaClient } from '@prisma/client'
import { internshipPlace } from '../../src/lib/internships/geocode'

async function main() {
  const dry = process.argv.includes('--dry')
  const prisma = new PrismaClient()
  try {
    const rows = await prisma.internshipPosting.findMany({ where: { locationCity: null, location: { not: null } }, select: { id: true, location: true }, take: 50_000 })
    const groups = new Map<string, { city: string; cbsa: string | null; ids: string[] }>()
    for (const r of rows) {
      const p = internshipPlace(r.location)
      if (!p.locationCity) continue
      const k = `${p.locationCity}|${p.cbsaCode ?? ''}`
      const g = groups.get(k) ?? { city: p.locationCity, cbsa: p.cbsaCode, ids: [] }
      g.ids.push(r.id)
      groups.set(k, g)
    }
    const placed = [...groups.values()].reduce((n, g) => n + g.ids.length, 0)
    console.log(`${rows.length} rows read, ${placed} name a town, ${[...groups.values()].filter((g) => g.cbsa).reduce((n, g) => n + g.ids.length, 0)} in a covered metro`)
    if (dry) return
    for (const g of groups.values()) {
      await prisma.internshipPosting.updateMany({ where: { id: { in: g.ids } }, data: { locationCity: g.city, cbsaCode: g.cbsa } })
    }
    console.log(`updated ${placed}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
