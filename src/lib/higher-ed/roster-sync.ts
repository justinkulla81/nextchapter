// The last step of a connector's nightly roster read, shared by the Salesforce and Anthology Student syncs: roster
// records in, unchanged ones dropped, the rest through the roster import, the people the system says are gone (deceased,
// confidential) marked do-not-contact. A student record never turns a held alum back into a student.
//
// Database reads: the held roster fields of the people read (~200 B each), in chunks of 5,000.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { parseRosterRecords } from './crm-csv'
import { importRosterRows } from './crm-import'
import { sameAsHeld, type HeldMember } from './roster-diff'

export type RosterSyncCounts = { imported: number; updated: number; unchanged: number; errors: number }

const HELD_SELECT = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const

export async function importRecordsIntoRoster(t: { institutionId: string; records: Record<string, unknown>[]; gone: string[]; fileName: string; createdBy: string }): Promise<RosterSyncCounts> {
  const out: RosterSyncCounts = { imported: 0, updated: 0, unchanged: 0, errors: 0 }
  const parsed = parseRosterRecords(t.records)
  const held = new Map<string, HeldMember>()
  const ids = parsed.rows.map((r) => r.externalId)
  for (let i = 0; i < ids.length; i += 5000) {
    for (const h of await prisma.institutionMember.findMany({ where: { institutionId: t.institutionId, externalId: { in: ids.slice(i, i + 5000) } }, select: HELD_SELECT })) if (h.externalId) held.set(h.externalId, h)
  }
  const rows = parsed.rows.map((r) => {
    const h = held.get(r.externalId)
    return h && r.affiliation === 'STUDENT' && (h.affiliation === 'ALUM' || h.affiliation === 'STAFF_ALUM') ? { ...r, affiliation: h.affiliation as typeof r.affiliation } : r
  })
  const changed = rows.filter((r) => !sameAsHeld(r, held.get(r.externalId)))
  out.unchanged = parsed.rows.length - changed.length
  if (changed.length || parsed.errors.length) {
    const imp = await importRosterRows({ institutionId: t.institutionId, rows: changed, errors: parsed.errors, fileName: t.fileName, createdBy: t.createdBy })
    if (imp.fileError) throw new Error(imp.fileError)
    out.imported = imp.imported
    out.updated = imp.updated
    out.errors = imp.errors.length
  }
  for (let i = 0; i < t.gone.length; i += 5000) {
    await prisma.institutionMember.updateMany({ where: { institutionId: t.institutionId, externalId: { in: t.gone.slice(i, i + 5000) }, doNotContact: false }, data: { doNotContact: true } })
  }
  return out
}
