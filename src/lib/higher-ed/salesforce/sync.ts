// The nightly Salesforce Education Cloud sync for one college (and "Sync now"). Read only: nothing is written to
// Salesforce. The college's Contact list view is read in full each night: NextChapter asks Salesforce for the view's
// query, keeps its filter, and picks its own columns from the Contact fields the org has (matched each night, so the
// college can change its fields without reconnecting). Rows that match the roster are dropped and the rest go through
// the roster import. Deceased and FERPA-confidential contacts are left out and marked do-not-contact if the roster already
// holds them; Email Opt Out and Do Not Contact carry over as do-not-contact.
//
// Data use: the held roster fields of the people in the view (~200 B each; 20k alumni ~4 MB a night). Reads from
// Salesforce are not database egress. API calls: about 4 plus one per 2,000 contacts (20k alumni ~14 a night).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { parseRosterRecords } from '../crm-csv'
import { importRosterRows } from '../crm-import'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { sameAsHeld, type HeldMember } from '../roster-diff'
import { SalesforceAuthError, SalesforceSession } from './client'
import { chooseFields, rosterRecord, viewQuery, type FieldMap } from './map'

const MAX_ROWS = 150_000

export type SalesforceSyncResult = { read: number; imported: number; updated: number; unchanged: number; errors: number; skipped: Record<string, number>; error?: string }

const HELD_SELECT = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const

/** The list view's query with NextChapter's columns, or an error a person can act on. */
export async function salesforceViewQuery(session: SalesforceSession, listViewId: string): Promise<{ soql: string; fields: FieldMap } | { error: string }> {
  const [fields, viewSoql] = await Promise.all([session.contactFields(), session.listViewQuery(listViewId)])
  const m = chooseFields(fields)
  if ('missing' in m) return { error: `The integration user can’t read the Contact ${m.missing.join(' or ')} field. Give its permission set read access to it.` }
  const soql = viewQuery(viewSoql, m)
  if (!soql) return { error: 'That list view isn’t a plain Contact list. Pick a Contact list view.' }
  return { soql, fields: m }
}

export async function syncSalesforce(institutionId: string, opts: { createdBy?: string } = {}): Promise<SalesforceSyncResult> {
  const result: SalesforceSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await prisma.institutionSalesforceConnection.findUnique({ where: { institutionId }, select: { id: true, host: true, clientId: true, clientSecret: true, listViewId: true, affiliation: true, status: true, connectedBy: true } })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const affiliation = c.affiliation === 'STUDENT' ? 'STUDENT' : 'ALUM'
  try {
    const session = new SalesforceSession({ host: c.host, clientId: c.clientId, clientSecret: decryptToken(c.clientSecret) })
    const q = await salesforceViewQuery(session, c.listViewId)
    if ('error' in q) throw new Error(q.error)
    const m = q.fields
    const records = new Map<string, Record<string, unknown>>()
    const gone: string[] = []
    for await (const page of session.query(q.soql, MAX_ROWS + 1)) {
      if (page.total !== null && page.total > MAX_ROWS) throw new Error(`The list view has more than ${MAX_ROWS.toLocaleString('en-US')} contacts. Narrow it in Salesforce.`)
      result.read += page.rows.length
      if (result.read > MAX_ROWS) throw new Error(`The list view has more than ${MAX_ROWS.toLocaleString('en-US')} contacts. Narrow it in Salesforce.`)
      for (const row of page.rows) {
        const r = rosterRecord(row, m, affiliation)
        if ('skip' in r) {
          result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
          if ((r.skip === 'deceased' || r.skip === 'confidential') && r.externalId) gone.push(r.externalId)
        } else {
          const id = String(r.record.external_id)
          if (!records.has(id)) records.set(id, r.record)
        }
      }
    }
    const parsed = parseRosterRecords([...records.values()])
    const held = new Map<string, HeldMember>()
    const ids = parsed.rows.map((r) => r.externalId)
    for (let i = 0; i < ids.length; i += 5000) {
      for (const h of await prisma.institutionMember.findMany({ where: { institutionId, externalId: { in: ids.slice(i, i + 5000) } }, select: HELD_SELECT })) if (h.externalId) held.set(h.externalId, h)
    }
    // A student view never turns an alum back into a student (an alum enrolled in a graduate program).
    const rows = parsed.rows.map((r) => {
      const h = held.get(r.externalId)
      return h && r.affiliation === 'STUDENT' && (h.affiliation === 'ALUM' || h.affiliation === 'STAFF_ALUM') ? { ...r, affiliation: h.affiliation as typeof r.affiliation } : r
    })
    const changed = rows.filter((r) => !sameAsHeld(r, held.get(r.externalId)))
    result.unchanged = parsed.rows.length - changed.length
    if (changed.length || parsed.errors.length) {
      const imp = await importRosterRows({ institutionId, rows: changed, errors: parsed.errors, fileName: 'Salesforce sync', createdBy: opts.createdBy ?? c.connectedBy })
      if (imp.fileError) throw new Error(imp.fileError)
      result.imported = imp.imported
      result.updated = imp.updated
      result.errors = imp.errors.length
    }
    for (let i = 0; i < gone.length; i += 5000) {
      await prisma.institutionMember.updateMany({ where: { institutionId, externalId: { in: gone.slice(i, i + 5000) }, doNotContact: false }, data: { doNotContact: true } })
    }
    await prisma.institutionSalesforceConnection.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await prisma.institutionSalesforceConnection.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof SalesforceAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}
