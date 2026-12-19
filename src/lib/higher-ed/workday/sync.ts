// The nightly Workday Student sync for one college (and "Sync now"). Read only: nothing is written to Workday.
// The whole report is read each night (Workday has no paging); rows that match the roster are dropped and the rest go
// through the roster import (cap, units, email conflicts). Deceased and confidential (FERPA) people are left out and
// marked do-not-contact if already on the roster.
//
// Data use: the held roster fields of the people in the report (~200 B each; 20k alumni ~4 MB a night). Reads from
// Workday are not database egress.

import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { decryptToken, encryptToken } from '@/lib/security/token-crypto'
import { parseRosterRecords } from '../crm-csv'
import { importRosterRows } from '../crm-import'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { sameAsHeld, type HeldMember } from '../roster-diff'
import { runReport, WorkdayAuthError, type WorkdayLogin } from './client'
import { missingColumns, rosterRecord } from './map'

const MAX_ROWS = 150_000

export type WorkdaySyncResult = { read: number; unchanged: number; imported: number; updated: number; errors: number; skipped: Record<string, number>; error?: string }

const SELECT = { id: true, institutionId: true, tenant: true, reportUrl: true, username: true, password: true, status: true, connectedBy: true } as const
type Connection = Prisma.InstitutionWorkdayConnectionGetPayload<{ select: typeof SELECT }>

const HELD_SELECT = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const

async function held(institutionId: string, ids: string[]): Promise<Map<string, HeldMember>> {
  const out = new Map<string, HeldMember>()
  for (let i = 0; i < ids.length; i += 5000) {
    for (const m of await prisma.institutionMember.findMany({ where: { institutionId, externalId: { in: ids.slice(i, i + 5000) } }, select: HELD_SELECT })) if (m.externalId) out.set(m.externalId, m)
  }
  return out
}

export async function syncWorkday(institutionId: string, opts: { createdBy?: string } = {}): Promise<WorkdaySyncResult> {
  const result: WorkdaySyncResult = { read: 0, unchanged: 0, imported: 0, updated: 0, errors: 0, skipped: {} }
  const c: Connection | null = await prisma.institutionWorkdayConnection.findUnique({ where: { institutionId }, select: SELECT })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  try {
    const login: WorkdayLogin = { username: decryptToken(c.username), password: decryptToken(c.password) }
    const { rows, username } = await runReport(decryptToken(c.reportUrl), login, c.tenant)
    if (username !== login.username) await prisma.institutionWorkdayConnection.update({ where: { id: c.id }, data: { username: encryptToken(username) } })
    if (rows.length > MAX_ROWS) throw new Error(`The report has ${rows.length.toLocaleString('en-US')} rows; ${MAX_ROWS.toLocaleString('en-US')} is the most a sync reads. Narrow it in Workday.`)
    const missing = missingColumns(rows)
    if (missing.length) throw new Error(`The report is missing column${missing.length > 1 ? 's' : ''} ${missing.join(', ')}. In Workday, set each field’s XML alias to the roster file’s names.`)
    result.read = rows.length
    const records: Record<string, unknown>[] = []
    const gone: string[] = []
    for (const r of rows) {
      const x = rosterRecord(r)
      if ('skip' in x) {
        result.skipped[x.skip] = (result.skipped[x.skip] ?? 0) + 1
        if ((x.skip === 'deceased' || x.skip === 'confidential') && x.externalId) gone.push(x.externalId)
        continue
      }
      records.push(x.record)
    }
    const parsed = parseRosterRecords(records)
    const have = await held(institutionId, parsed.rows.map((r) => r.externalId))
    const changed = parsed.rows.filter((r) => !sameAsHeld(r, have.get(r.externalId)))
    result.unchanged = parsed.rows.length - changed.length
    if (changed.length || parsed.errors.length) {
      const imp = await importRosterRows({ institutionId, rows: changed, errors: parsed.errors, fileName: 'Workday sync', createdBy: opts.createdBy ?? c.connectedBy })
      if (imp.fileError) throw new Error(imp.fileError)
      result.imported = imp.imported
      result.updated = imp.updated
      result.errors = imp.errors.length
    }
    for (let i = 0; i < gone.length; i += 5000) {
      await prisma.institutionMember.updateMany({ where: { institutionId, externalId: { in: gone.slice(i, i + 5000) }, doNotContact: false }, data: { doNotContact: true } })
    }
    await prisma.institutionWorkdayConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionWorkdayConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof WorkdayAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}

/** Checks the report before it is saved: the login works and the columns are there. */
export async function testReport(url: string, login: WorkdayLogin, tenant: string): Promise<{ rows: number; username: string } | { error: string }> {
  try {
    const r = await runReport(url, login, tenant)
    const missing = missingColumns(r.rows)
    if (missing.length) return { error: `The report is missing column${missing.length > 1 ? 's' : ''} ${missing.join(', ')}. In Workday, set each field’s XML alias to exactly that.` }
    return { rows: r.rows.length, username: r.username }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Workday could not be reached.' }
  }
}
