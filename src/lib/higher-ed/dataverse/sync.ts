// The nightly Reach / Raise (Dataverse) sync for one college (and "Sync now"). Read only: nothing is written to
// Dynamics. The college's saved contact view is read in full each night (5,000 a page); its columns are matched on the
// first page, so the college can change the view without reconnecting. Rows that match the roster are dropped and the
// rest go through the roster import. Deceased and deactivated contacts are left out and marked do-not-contact if the
// roster already holds them; Do Not Email carries over as do-not-contact.
//
// Data use: the held roster fields of the people in the view (~200 B each; 20k alumni ~4 MB a night). Reads from
// Dataverse are not database egress.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { parseRosterRecords } from '../crm-csv'
import { importRosterRows } from '../crm-import'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { sameAsHeld, type HeldMember } from '../roster-diff'
import { DataverseAuthError, DataverseSession } from './client'
import { chooseColumns, rosterRecord, type ColumnMap } from './map'

const MAX_ROWS = 150_000

export type DataverseSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

const HELD_SELECT = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const

export async function syncDataverse(institutionId: string, opts: { createdBy?: string } = {}): Promise<DataverseSyncResult> {
  const result: DataverseSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionDataverseConnection.findUnique({ where: { institutionId }, select: { id: true, envUrl: true, tenantId: true, clientId: true, clientSecret: true, viewId: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  try {
    const session = new DataverseSession({ envUrl: c.envUrl, tenantId: c.tenantId, clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) })
    let map: ColumnMap | null = null
    const records: Record<string, unknown>[] = []
    const gone: string[] = []
    for await (const page of session.viewPages(c.viewId, MAX_ROWS + 1)) {
      if (!map && page.length) {
        const m = chooseColumns(page)
        if ('missing' in m) throw new Error(`The view has no ${m.missing.join(' or ')} column. Add it to the view in Dynamics.`)
        map = m
      }
      result.read += page.length
      if (result.read > MAX_ROWS) throw new Error(`The view has more than ${MAX_ROWS.toLocaleString('en-US')} contacts. Narrow it to your alumni in Dynamics.`)
      for (const row of page) {
        const r = rosterRecord(row, map!)
        if ('skip' in r) {
          result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
          if ((r.skip === 'deceased' || r.skip === 'inactive') && r.externalId) gone.push(r.externalId)
        } else records.push(r.record)
      }
    }
    const parsed = parseRosterRecords(records)
    const held = new Map<string, HeldMember>()
    const ids = parsed.rows.map((r) => r.externalId)
    for (let i = 0; i < ids.length; i += 5000) {
      for (const h of await prisma.institutionMember.findMany({ where: { institutionId, externalId: { in: ids.slice(i, i + 5000) } }, select: HELD_SELECT })) if (h.externalId) held.set(h.externalId, h)
    }
    const changed = parsed.rows.filter((r) => !sameAsHeld(r, held.get(r.externalId)))
    result.unchanged = parsed.rows.length - changed.length
    if (changed.length || parsed.errors.length) {
      const imp = await importRosterRows({ institutionId, rows: changed, errors: parsed.errors, fileName: 'Dynamics sync', createdBy: opts.createdBy ?? c.connectedBy })
      if (imp.fileError) throw new Error(imp.fileError)
      result.imported = imp.imported
      result.updated = imp.updated
      result.errors = imp.errors.length
    }
    for (let i = 0; i < gone.length; i += 5000) {
      await prisma.institutionMember.updateMany({ where: { institutionId, externalId: { in: gone.slice(i, i + 5000) }, doNotContact: false }, data: { doNotContact: true } })
    }
    await prisma.institutionDataverseConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionDataverseConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof DataverseAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
