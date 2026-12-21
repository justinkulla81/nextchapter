'use server'

import { randomInt } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'

// Talent Hub (workforce) and Career Services (colleges) › AI skills challenge: the invite groups an organization sends people to
// noexperienceneeded.ai with. A group is a name and a code; the code rides on the invite link.
export type NenCohortResult = { ok?: boolean; message?: string; error?: string } | undefined

const WORKSPACES = ['hub', 'career'] as const
type NenWorkspace = (typeof WORKSPACES)[number]
const ws = (w: string): NenWorkspace => (WORKSPACES.includes(w as NenWorkspace) ? (w as NenWorkspace) : 'hub')

// No 0/O or 1/I/L, so a code read aloud or retyped still works.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

const done = (slug: string) => revalidatePath(`/i/${slug}`, 'layout')

export async function createNenCohort(slug: string, workspace: string, _prev: NenCohortResult, f: FormData): Promise<NenCohortResult> {
  const ctx = await requireWorkspace(slug, ws(workspace), { write: true })
  const name = String(f.get('name') ?? '').trim().slice(0, 80)
  if (name.length < 2) return { error: 'Give the group a name, like "Spring 2027 cohort", so you can tell its results apart.' }
  const open = await prisma.crucibleCohort.count({ where: { institutionId: ctx.institution.id, archivedAt: null } })
  if (open >= 50) return { error: 'You have 50 open groups. Close one you no longer use, then add this one.' }
  for (let i = 0; i < 4; i++) {
    try {
      const c = await prisma.crucibleCohort.create({
        data: { institutionId: ctx.institution.id, name, code: newCode(), createdBy: ctx.userId },
        select: { id: true },
      })
      captureServerEvent(ctx.userId, 'nen_cohort_created', { institutionId: ctx.institution.id, cohortId: c.id, workspace: ws(workspace) })
      done(slug)
      return { ok: true, message: `Added “${name}”. Copy its invite link below and send it to the group.` }
    } catch (e) {
      // A code collision (unique index): try another code.
      if (!(e instanceof Error) || !/Unique constraint/i.test(e.message)) throw e
    }
  }
  return { error: 'Could not make a code for the group. Try again.' }
}

export async function setNenCohortOpen(slug: string, workspace: string, id: string, open: boolean): Promise<{ error?: string; message?: string }> {
  const ctx = await requireWorkspace(slug, ws(workspace), { write: true })
  const r = await prisma.crucibleCohort.updateMany({
    where: { id, institutionId: ctx.institution.id },
    data: { archivedAt: open ? null : new Date() },
  })
  if (r.count === 0) return { error: 'That group was not found.' }
  captureServerEvent(ctx.userId, open ? 'nen_cohort_reopened' : 'nen_cohort_archived', { institutionId: ctx.institution.id, cohortId: id })
  done(slug)
  return { message: open ? 'Group reopened. Its invite link works again.' : 'Group closed. Its invite link no longer adds people; its results stay.' }
}
