'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import { addBoardDomain, checkBoardDomain } from '@/lib/regions/board-domain-vercel'
import { readBoardDomainFor, writeBoardDomain } from '@/lib/regions/board-domain-server'

export type AdminBoardDomainState = { ok?: boolean; message?: string; error?: string } | undefined

// /support/admin/institutions: a NextChapter admin connects an organization's board address to our Vercel project (the only place a
// domain is added), or checks it again. Fail-soft: a Vercel refusal is saved on the setting and shown, never thrown.
export async function connectBoardDomain(institutionId: string, check: boolean): Promise<AdminBoardDomainState> {
  const user = await requireAdmin()
  const current = await readBoardDomainFor(institutionId)
  const d = current?.domain
  if (!d) return { error: 'This organization has not asked for an address.' }
  const r = check ? await checkBoardDomain(d.host) : await addBoardDomain(d.host)
  const now = new Date().toISOString()
  await writeBoardDomain(institutionId, {
    ...d,
    status: r.status,
    addedAt: !check && r.status !== 'error' ? now : (d.addedAt ?? null),
    checkedAt: now,
    cnameTarget: r.cnameTarget ?? d.cnameTarget ?? null,
    txt: r.txt ?? null,
    error: r.error ?? null,
    verifiedAt: r.verified ? (d.verifiedAt ?? now) : null,
  })
  captureServerEvent(user.id, check ? 'board_domain_checked' : 'board_domain_connected', { institutionId, host: d.host, status: r.status, by: 'nextchapter' })
  revalidatePath('/support/admin/institutions')
  if (r.status === 'error') return { error: r.error ?? 'Vercel refused the request.' }
  return { ok: true, message: r.verified ? `${d.host} is live.` : `${d.host} is on the project; waiting for its DNS record.` }
}
