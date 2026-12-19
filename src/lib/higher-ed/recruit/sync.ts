// The nightly Ellucian CRM sync for one college and product (and "Sync now"): Recruit or CRM Advance (products.ts).
// Read only: nothing is written to Dynamics. A saved view the college picks (contacts; for Recruit also applications:
// opportunities with the applicant's contact columns) is read in full each night into the roster as students or
// alumni, through the same path as Reach / Raise (dataverse/sync.ts readViewIntoRoster). An alum stays an alum.
//
// Data use: the held roster fields of the people in the view (~200 B each; 10k people ~2 MB a night).

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { DataverseAuthError, DataverseSession, type DataverseLogin, type ViewTable } from '../dataverse/client'
import { readViewIntoRoster, type DataverseSyncResult } from '../dataverse/sync'
import { ELLUCIAN_CRM, type EllucianCrmProduct } from './products'

/** The product's connection table. Both tables have the same columns (prisma/schema.prisma). */
export function crmConnections(product: EllucianCrmProduct) {
  return (product === 'ADVANCE' ? prisma.institutionAdvanceConnection : prisma.institutionRecruitConnection) as unknown as typeof prisma.institutionRecruitConnection
}

export type RecruitSecrets = { auth: string; envUrl: string; adfsHost: string | null; tenantId: string | null; clientId: string; username: string | null; secret: string }

/** A session from a saved (encrypted) connection or from the form's plain values. */
export function recruitSession(c: RecruitSecrets, plain = false): DataverseSession {
  const open = (v: string) => (plain ? v : decryptToken(v))
  const login: DataverseLogin =
    c.auth === 'ENTRA'
      ? { kind: 'entra', envUrl: c.envUrl, tenantId: c.tenantId ?? '', clientId: c.clientId, clientSecret: open(c.secret) }
      : { kind: 'adfs', envUrl: c.envUrl, adfsHost: c.adfsHost ?? '', clientId: c.clientId, username: c.username ? open(c.username) : '', password: open(c.secret) }
  return new DataverseSession(login)
}

export const asTable = (t: string): ViewTable => (t === 'opportunity' ? 'opportunity' : 'contact')

export async function syncEllucianCrm(product: EllucianCrmProduct, institutionId: string, opts: { createdBy?: string } = {}): Promise<DataverseSyncResult> {
  const p = ELLUCIAN_CRM[product]
  const table = crmConnections(product)
  const result: DataverseSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, errors: 0, skipped: {} }
  const c = await table.findUnique({
    where: { institutionId },
    select: { id: true, auth: true, envUrl: true, adfsHost: true, tenantId: true, clientId: true, username: true, secret: true, viewTable: true, viewId: true, affiliation: true, status: true, connectedBy: true },
  })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  try {
    await readViewIntoRoster(
      recruitSession(c),
      { institutionId, viewId: c.viewId, table: asTable(c.viewTable), affiliation: c.affiliation === 'ALUM' || c.affiliation === 'STUDENT' ? c.affiliation : p.defaultAffiliation, fileName: p.fileName, createdBy: opts.createdBy ?? c.connectedBy },
      result,
    )
    await table.update({ where: { id: c.id }, data: { lastSyncAt: new Date(), lastError: null } })
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    await table.update({ where: { id: c.id }, data: { lastError: result.error, ...(e instanceof DataverseAuthError ? { status: 'NEEDS_RECONNECT' } : {}) } })
  }
  return result
}

export const syncRecruit = (institutionId: string, opts: { createdBy?: string } = {}) => syncEllucianCrm('RECRUIT', institutionId, opts)
export const syncAdvance = (institutionId: string, opts: { createdBy?: string } = {}) => syncEllucianCrm('ADVANCE', institutionId, opts)
