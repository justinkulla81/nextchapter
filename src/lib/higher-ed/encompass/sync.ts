// The nightly Encompass sync for one college (and "Sync now"). Read only: nothing is written to Encompass.
//
// Members changed since the last run come in window by window (GetMembersChangedDuring), oldest first. A window that
// Encompass can't finish (90 seconds on its side) or that returns more than 2,000 members is split in half, down to a
// day; each finished window moves the watermark on, so a first sync of a large site carries on the next night. Rows
// that match the roster are dropped and the rest go through the roster import. Deceased members are left out and
// marked do-not-contact if the roster already holds them. Every member is an alum.
//
// Data use: per window, the held roster fields of the members in it (~200 B each). A 50k-member first sync is ~10 MB,
// spread over the nights it takes; after that, only the day's changes. Reads from Encompass are not database egress.

import 'server-only'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/security/token-crypto'
import { parseRosterRecords, type RosterRow } from '../crm-csv'
import { importRosterRows } from '../crm-import'
import { institutionEntitlements } from '@/lib/plans/entitlements'
import { sameAsHeld, type HeldMember } from '../roster-diff'
import { EncompassAuthError, EncompassError, isRegion, membersChangedDuring, type EncompassLogin } from './client'
import { centralTime, rosterRecord, type ColumnMap } from './map'

const START = new Date('1995-01-01T00:00:00Z') // before any Encompass site was built
const DAY = 86_400_000
const MAX_WINDOW = 1095 * DAY
const MAX_IN_WINDOW = 2000
const MAX_IMPORT = 8000

export type EncompassSyncResult = { read: number; imported: number; updated: number; unchanged: number; skipped: Record<string, number>; caughtUp: boolean; error?: string }

const SELECT = { id: true, institutionId: true, region: true, login: true, password: true, columns: true, syncedThrough: true, status: true, connectedBy: true } as const
const HELD_SELECT = { externalId: true, email: true, firstName: true, lastName: true, affiliation: true, classYear: true, degree: true, major: true, school: true, department: true, lastKnownEmployer: true, lastKnownTitle: true, doNotContact: true } as const

export function readColumnMap(raw: unknown): ColumnMap | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  if (!o || !str(o.email) || !str(o.firstName) || !str(o.lastName)) return null
  return { email: str(o.email)!, firstName: str(o.firstName)!, lastName: str(o.lastName)!, classYear: str(o.classYear), deceased: str(o.deceased), degree: str(o.degree), major: str(o.major) }
}

export async function syncEncompass(institutionId: string, opts: { deadline: number; createdBy?: string; now?: Date }): Promise<EncompassSyncResult> {
  const result: EncompassSyncResult = { read: 0, imported: 0, updated: 0, unchanged: 0, skipped: {}, caughtUp: false }
  const c = await prisma.institutionEncompassConnection.findUnique({ where: { institutionId }, select: SELECT })
  if (!c || c.status !== 'CONNECTED') return { ...result, error: 'Not connected.' }
  const inst = await prisma.institution.findUnique({ where: { id: institutionId }, select: { plan: true, isDemo: true } })
  if (!inst || inst.isDemo || !institutionEntitlements({ plan: inst.plan }).crmExchange) return { ...result, error: 'The CRM exchange is not on this plan.' }
  const map = readColumnMap(c.columns)
  if (!map) return { ...result, error: 'Reconnect Encompass: its columns were not saved.' }
  const login: EncompassLogin = { region: isRegion(c.region) ? c.region : 'US', login: decryptToken(c.login), password: decryptToken(c.password) }
  const now = opts.now ?? new Date()
  let from = c.syncedThrough ?? START
  let width = c.syncedThrough ? Math.min(MAX_WINDOW, Math.max(DAY, now.getTime() - from.getTime())) : MAX_WINDOW
  const pending: RosterRow[] = []
  const gone: string[] = []

  try {
    while (Date.now() < opts.deadline && pending.length < MAX_IMPORT && from < now) {
      const to = new Date(Math.min(now.getTime(), from.getTime() + width))
      let members
      try {
        members = await membersChangedDuring(login, centralTime(from), centralTime(to), map)
      } catch (e) {
        if (e instanceof EncompassError && width > DAY) {
          width = Math.max(DAY, Math.floor(width / 2)) // too big for one request: try half
          continue
        }
        throw e
      }
      if (members.length > MAX_IN_WINDOW && width > DAY) {
        width = Math.max(DAY, Math.floor(width / 2))
        continue
      }
      result.read += members.length
      const records: Record<string, unknown>[] = []
      for (const m of members) {
        const r = rosterRecord(m, map)
        if ('skip' in r) {
          result.skipped[r.skip] = (result.skipped[r.skip] ?? 0) + 1
          if (r.skip === 'deceased') gone.push(m.constituentId)
        } else records.push(r.record)
      }
      const parsed = parseRosterRecords(records)
      const held = new Map<string, HeldMember>()
      const ids = parsed.rows.map((r) => r.externalId)
      for (let i = 0; i < ids.length; i += 5000) {
        for (const h of await prisma.institutionMember.findMany({ where: { institutionId, externalId: { in: ids.slice(i, i + 5000) } }, select: HELD_SELECT })) if (h.externalId) held.set(h.externalId, h)
      }
      for (const r of parsed.rows) {
        if (sameAsHeld(r, held.get(r.externalId))) result.unchanged++
        else pending.push(r)
      }
      from = to
      // Few changes: widen again for the next window.
      if (members.length < MAX_IN_WINDOW / 4) width = Math.min(MAX_WINDOW, width * 2)
    }
    result.caughtUp = from >= now
  } catch (e) {
    result.error = e instanceof Error ? e.message.slice(0, 300) : 'The sync failed.'
    if (e instanceof EncompassAuthError) {
      await prisma.institutionEncompassConnection.update({ where: { id: c.id }, data: { status: 'NEEDS_RECONNECT', lastError: result.error } })
      return result
    }
  }

  // Save what was read before any stop: the watermark only moves past windows that were read in full.
  if (pending.length) {
    const imp = await importRosterRows({ institutionId, rows: pending, errors: [], fileName: 'Encompass sync', createdBy: opts.createdBy ?? c.connectedBy })
    if (imp.fileError) result.error ??= imp.fileError
    result.imported = imp.imported
    result.updated = imp.updated
  }
  for (let i = 0; i < gone.length; i += 5000) {
    await prisma.institutionMember.updateMany({ where: { institutionId, externalId: { in: gone.slice(i, i + 5000) }, doNotContact: false }, data: { doNotContact: true } })
  }
  // A cap-blocked import keeps the watermark where it was, so those people come back once there is room.
  const advance = !(pending.length && result.error && !result.imported && !result.updated)
  await prisma.institutionEncompassConnection.update({
    where: { id: c.id },
    data: { ...(advance && from > (c.syncedThrough ?? START) ? { syncedThrough: from } : {}), lastSyncAt: new Date(), lastError: result.error ?? null },
  })
  return result
}

