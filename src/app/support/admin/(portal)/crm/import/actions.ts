'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { findEmailOwner, canonicalEmail } from '@/lib/crm/email-owner'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { isRealOrgName } from '@/lib/crm/normalize'
import type { CrmPersonRole } from '@prisma/client'
import { BROWSER_MAX_UPLOAD_BYTES } from '@/lib/uploads/browser-limit'

/** Minimal RFC-4180 parse. Quoted newlines are real in exported CRM files. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const src = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++ } else inQuotes = false }
      else field += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else field += ch
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function pick(rec: Record<string, string>, names: string[]): string | null {
  for (const n of names) {
    const hit = Object.keys(rec).find((k) => k.toLowerCase().trim() === n.toLowerCase())
    if (hit && rec[hit]?.trim()) return rec[hit].trim()
  }
  return null
}

function slugOf(url: string | null): string | null {
  if (!url) return null
  const m = url.toLowerCase().match(/linkedin\.com\/in\/([^/?#\s]+)/)
  return m ? m[1].replace(/\/+$/, '') : null
}

export interface ImportRowPlan {
  index: number
  name: string
  company: string | null
  title: string | null
  email: string | null
  phone: string | null
  linkedinUrl: string | null
  /** 'duplicate': the same email as an earlier row in this file. */
  action: 'create' | 'update' | 'confirm' | 'deleted' | 'duplicate'
  matchedOn: string | null
  matchedId: string | null
  matchedName: string | null
  /** Who already holds this row's email, when it isn't the matched person.
   * The row still applies; the address doesn't. */
  emailOwnedBy: string | null
}

export interface ImportPreview {
  ok: boolean
  message: string
  fileName?: string
  headers?: string[]
  plan?: ImportRowPlan[]
  counts?: { create: number; update: number; confirm: number; deleted: number; duplicate: number; emailConflicts: number }
  payload?: string
}

/**
 * Reads an uploaded CSV and returns what WOULD happen — nothing is written.
 *
 * The match ladder is the same one the migration used: LinkedIn slug, then
 * email, then name+company. A name-only collision is never resolved
 * automatically; it comes back as 'confirm' so you decide per row, because a
 * shared name is not evidence of a shared person.
 */
export async function previewImport(_prev: unknown, formData: FormData): Promise<ImportPreview> {
  await requireAdmin()
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: 'Choose a CSV file to upload.' }
  }
  if (file.size > BROWSER_MAX_UPLOAD_BYTES) {
    return { ok: false, message: 'That file is over 4 MB. Split it and upload in parts.' }
  }

  const text = await file.text()
  const grid = parseCsv(text)
  if (grid.length < 2) return { ok: false, message: 'That file has a header but no rows.' }

  const headers = grid[0].map((h) => h.trim())
  const records = grid.slice(1).map((cells) => {
    const r: Record<string, string> = {}
    headers.forEach((h, i) => { if (h) r[h] = (cells[i] ?? '').trim() })
    return r
  })

  const nameCols = ['Full Name', 'Name', 'full_name']
  const firstCols = ['First Name', 'first_name']
  const lastCols = ['Last Name', 'last_name']

  const plan: ImportRowPlan[] = []
  // Row numbers as a spreadsheet shows them: the header is row 1.
  const seenEmails = new Map<string, { row: number; name: string }>()
  for (const [i, rec] of records.entries()) {
    const name =
      pick(rec, nameCols) ??
      ([pick(rec, firstCols), pick(rec, lastCols)].filter(Boolean).join(' ').trim() || null)
    if (!name) continue
    const company = pick(rec, ['Company', 'Organization', 'Organization'])
    const title = pick(rec, ['Position', 'Title', 'Job Title'])
    const email = pick(rec, ['Email', 'Email Address'])?.toLowerCase() ?? null
    const phone = pick(rec, ['Phone', 'Phone Number', 'Mobile', 'Mobile Phone', 'Cell'])
    const linkedinUrl = pick(rec, ['LinkedIn URL', 'LinkedIn', 'URL', 'Profile'])
    const slug = slugOf(linkedinUrl)

    let action: ImportRowPlan['action'] = 'create'
    let matchedOn: string | null = null
    let matched: { id: string; fullName: string } | null = null

    if (slug) {
      const hit = await prisma.crmPerson.findUnique({ where: { linkedinSlug: slug }, select: { id: true, fullName: true, deletedAt: true } })
      if (hit) { action = hit.deletedAt ? 'deleted' : 'update'; matchedOn = 'LinkedIn URL'; matched = hit }
    }
    if (!matched && email) {
      // Every address a person holds, Gmail variants included — see
      // findEmailOwner. This used to check the primary column only.
      const owner = await findEmailOwner(email, { includeDeleted: true })
      const hit = owner ? { id: owner.id, fullName: owner.fullName, deletedAt: owner.deleted ? new Date() : null } : null
      if (hit) { action = hit.deletedAt ? 'deleted' : 'update'; matchedOn = 'email'; matched = hit }
    }
    if (!matched && isRealOrgName(company)) {
      const key = normalizeOrgName(company)
      const nk = `${name.toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()}|${key}`
      const hit = await prisma.crmPerson.findFirst({ where: { normalizedKey: nk }, select: { id: true, fullName: true, deletedAt: true } })
      if (hit) { action = hit.deletedAt ? 'deleted' : 'update'; matchedOn = 'name + company'; matched = hit }
    }
    if (!matched) {
      const hit = await prisma.crmPerson.findFirst({
        where: { fullName: { equals: name, mode: 'insensitive' } },
        select: { id: true, fullName: true, deletedAt: true },
      })
      // A deleted person matched only by name is still a real signal not to
      // silently create a duplicate — same "skip, don't resurrect" rule as
      // the stronger identifiers above, just via the weaker match tier.
      if (hit) { action = hit.deletedAt ? 'deleted' : 'confirm'; matchedOn = 'name only'; matched = hit }
    }

    // One address, one person — two checks the import never made. The
    // address may belong to someone other than the person this row matched,
    // and the same address may appear twice in this file, which used to
    // create two people.
    let emailOwnedBy: string | null = null
    const canon = canonicalEmail(email)
    if (canon) {
      const earlier = seenEmails.get(canon)
      if (earlier && action === 'create') {
        action = 'duplicate'
        emailOwnedBy = `row ${earlier.row} (${earlier.name}) in this file`
      } else if (matched && action !== 'deleted') {
        const owner = await findEmailOwner(email, { excludePersonId: matched.id })
        if (owner) emailOwnedBy = owner.fullName
      }
      if (!earlier) seenEmails.set(canon, { row: i + 2, name })
    }

    plan.push({
      index: i, name, company, title, email, phone, linkedinUrl,
      action, matchedOn, matchedId: matched?.id ?? null, matchedName: matched?.fullName ?? null,
      emailOwnedBy,
    })
  }

  const counts = {
    create: plan.filter((p) => p.action === 'create').length,
    update: plan.filter((p) => p.action === 'update').length,
    confirm: plan.filter((p) => p.action === 'confirm').length,
    deleted: plan.filter((p) => p.action === 'deleted').length,
    duplicate: plan.filter((p) => p.action === 'duplicate').length,
    emailConflicts: plan.filter((p) => p.emailOwnedBy && p.action !== 'duplicate').length,
  }

  // The plan goes back to the server when you apply it, and it can be bigger than the file it came from.
  const payload = JSON.stringify(plan)
  if (Buffer.byteLength(payload) > BROWSER_MAX_UPLOAD_BYTES) return { ok: false, message: 'That file has too many rows to import in one go. Split it and upload in parts.' }

  return {
    ok: true,
    fileName: file.name,
    headers,
    plan,
    counts,
    payload,
    message: `${plan.length} rows read from ${file.name}. Nothing has been saved yet.`,
  }
}

/**
 * Applies a previewed plan. Rows marked 'confirm' are applied only where you
 * explicitly chose merge or create on the preview screen.
 */
export async function applyImport(_prev: unknown, formData: FormData): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin()
  const raw = String(formData.get('payload') ?? '')
  if (!raw) return { ok: false, message: 'Nothing to apply — upload a file first.' }

  let plan: ImportRowPlan[]
  try { plan = JSON.parse(raw) as ImportRowPlan[] }
  catch { return { ok: false, message: "Couldn't read that plan. Upload the file again." } }

  const decisions = new Map<number, string>()
  for (const [k, v] of formData.entries()) {
    if (k.startsWith('decide-')) decisions.set(Number(k.slice(7)), String(v))
  }

  let created = 0, updated = 0, skipped = 0, duplicates = 0

  for (const row of plan) {
    // A previously-deleted person is never resurrected by a re-upload — no
    // decision is offered for this on the preview screen, it always skips.
    if (row.action === 'deleted') { skipped++; continue }
    if (row.action === 'duplicate') { duplicates++; continue }
    const decision = row.action === 'confirm' ? decisions.get(row.index) ?? 'skip' : row.action
    if (decision === 'skip') { skipped++; continue }

    const slug = slugOf(row.linkedinUrl)
    let orgId: string | null = null
    let orgKey: string | null = null
    if (isRealOrgName(row.company)) {
      orgKey = normalizeOrgName(row.company)
      if (orgKey) {
        const org = await prisma.crmOrganization.upsert({
          where: { canonicalNameNormalized: orgKey },
          create: { name: row.company, canonicalNameNormalized: orgKey, orgTypes: ['EMPLOYER'] },
          update: {},
        })
        orgId = org.id
      }
    }

    const targetId = decision === 'merge' ? row.matchedId : decision === 'update' ? row.matchedId : null

    if (targetId) {
      const existing = await prisma.crmPerson.findUniqueOrThrow({ where: { id: targetId } })
      // Re-checked at apply time, not trusted from the preview: the address
      // may have been given to someone in between.
      const emailFree = row.email && !(await findEmailOwner(row.email, { excludePersonId: targetId }))
      await prisma.crmPerson.update({
        where: { id: targetId },
        data: {
          email: existing.email ?? (emailFree ? row.email : null),
          phone: existing.phone ?? row.phone,
          linkedinSlug: existing.linkedinSlug ?? slug,
          linkedinUrl: existing.linkedinUrl ?? row.linkedinUrl,
        },
      })
      if (orgId) {
        await prisma.crmAffiliation.upsert({
          where: { personId_orgId_title: { personId: targetId, orgId, title: row.title ?? '' } },
          create: { personId: targetId, orgId, title: row.title ?? '' },
          update: {},
        })
      }
      updated++
    } else {
      if (row.email && (await findEmailOwner(row.email))) { duplicates++; continue }
      const person = await prisma.crmPerson.create({
        data: {
          fullName: row.name,
          firstName: row.name.split(' ')[0] ?? null,
          lastName: row.name.split(' ').slice(1).join(' ') || null,
          linkedinSlug: slug, linkedinUrl: row.linkedinUrl,
          email: row.email, emails: row.email ? [row.email] : [],
          phone: row.phone,
          normalizedKey: orgKey
            ? `${row.name.toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()}|${orgKey}`
            : null,
          roles: [] as CrmPersonRole[],
          needsCompletion: !row.title || !orgId,
          // A real email is a real, reachable contact — worth a baseline
          // follow-up by default rather than sitting unprioritized.
          priority: row.email ? 'P2' : undefined,
        },
      })
      if (orgId) await prisma.crmAffiliation.create({ data: { personId: person.id, orgId, title: row.title ?? '' } })
      await prisma.crmSourceRecord.create({
        data: { sourceFile: 'MANUAL', rawJson: { ...row }, personId: person.id, matchTier: 'CREATE' },
      })
      created++
    }
  }

  captureServerEvent(admin.email ?? 'admin', 'crm_csv_imported', { created, updated, skipped, duplicates, rows: plan.length })
  revalidatePath('/support/admin/crm')
  const dupeNote = duplicates > 0
    ? ` Not added: ${duplicates} whose email already belongs to someone — one address, one person.`
    : ''
  return { ok: true, message: `Added ${created}, updated ${updated}, skipped ${skipped}.${dupeNote}` }
}
