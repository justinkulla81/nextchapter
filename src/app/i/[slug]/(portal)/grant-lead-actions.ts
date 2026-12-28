'use server'

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { grantProgramFor } from '@/lib/workforce/grant-config'
import { parseLeadImport } from '@/lib/workforce/grant-leads'

// Reports › State grant report › Import leads (staff only, never a read-only seat): leads from the organization's other sources (an
// ad agency's form) for the state grant's lead count. Each row is checked (grant-leads.ts parseLeadImport), duplicates by email are
// skipped, and rows without consent are kept as not-a-lead. Data use per upload: one read of the addresses already imported among the
// file's (≤ 5,000 × ~40 B) and one batched insert.

export type LeadImportResult = { ok?: boolean; message?: string; error?: string; errors?: { line: number; message: string }[] } | undefined

const MAX_BYTES = 2_000_000

export async function importGrantLeads(slug: string, _prev: LeadImportResult, f: FormData): Promise<LeadImportResult> {
  const ctx = await requireWorkspace(slug, 'admin', { write: true })
  const inst = await prisma.institution.findUnique({ where: { id: ctx.institution.id }, select: { id: true, slug: true, orgType: true, enabledFeatures: true } })
  const cfg = inst ? grantProgramFor(inst) : null
  if (!inst || !cfg) return { error: 'Lead import is for organizations reporting on a state grant.' }
  const file = f.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose a CSV file to import.' }
  if (file.size > MAX_BYTES) return { error: 'The file is over 2 MB. Split it into smaller files.' }
  const source = f.get('source') === 'other' ? 'other' : 'agency'
  const text = await file.text()
  // The file's addresses already imported for this organization, read by the (institutionId, email) index.
  const emails = [...new Set((text.match(/[^\s@,;"<>]+@[^\s@,;"<>]+\.[^\s@,;"<>]+/g) ?? []).map((e) => e.toLowerCase()))].slice(0, 10_000)
  const already = new Set(
    emails.length
      ? (await prisma.grantLeadImport.findMany({ where: { institutionId: inst.id, email: { in: emails } }, take: emails.length, select: { email: true } })).map((r) => r.email)
      : [],
  )
  const r = parseLeadImport(text, cfg, already)
  if (r.fileError) return { error: r.fileError }
  if (r.rows.length) {
    await prisma.grantLeadImport.createMany({
      data: r.rows.map((x) => ({ institutionId: inst.id, email: x.email, name: x.name, state: x.state, target: x.target, consent: x.consent, source, sourceDetail: x.sourceDetail, isLead: x.isLead, reason: x.reason, uploadedBy: ctx.userId })),
      skipDuplicates: true,
    })
  }
  captureServerEvent(ctx.userId, 'lead_import_uploaded', { institutionId: inst.id, rows: r.rows.length, leads: r.leads, duplicates: r.duplicates, errors: r.errors.length, source })
  revalidatePath(`/i/${slug}`, 'layout')
  const n = (k: number, one: string, many: string) => `${k.toLocaleString('en-US')} ${k === 1 ? one : many}`
  return {
    ok: true,
    message: `Imported ${n(r.rows.length, 'person', 'people')}: ${n(r.leads, 'qualified lead', 'qualified leads')}, ${n(r.rows.length - r.leads, 'not a lead', 'not leads')} (kept, with the reason). ${n(r.duplicates, 'duplicate', 'duplicates')} skipped.${r.errors.length ? ` ${n(r.errors.length, 'row was', 'rows were')} not imported:` : ''}`,
    errors: r.errors.slice(0, 20),
  }
}
