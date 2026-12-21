'use server'

// Talent Hub › Board curation: which employers the organization's region board and embed show, the jobs it pins, and whether
// employers get the one "Filled?" email. Each change writes one key of enabledFeatures.boardCuration (setCurationKey), so no other
// setting is touched. The board's own copy (CDN) refreshes within the hour.

import { revalidatePath } from 'next/cache'
import { requireWorkspace } from '@/lib/higher-ed/access'
import { captureServerEvent } from '@/lib/posthog/server'
import { MAX_LISTED_EMPLOYERS, employerKey, pinBlocked } from '@/lib/regions/board-owner'
import { readInstitutionCuration, regionOwnedBy, setCurationKey } from '@/lib/regions/board-owner-server'

export type BoardResult = { ok?: boolean; error?: string; message?: string } | undefined

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim()
const NO_REGION = 'Your organization does not run a region board yet. Ask NextChapter to set one up.'
const SOON = 'The board and the embed show it within the hour.'

async function owner(slug: string) {
  const ctx = await requireWorkspace(slug, 'hub', { write: true })
  const region = regionOwnedBy(ctx.institution.slug)
  return { ctx, region }
}

export async function setBoardMode(slug: string, _prev: BoardResult, f: FormData): Promise<BoardResult> {
  const { ctx, region } = await owner(slug)
  if (!region) return { error: NO_REGION }
  const mode = str(f, 'mode') === 'only' ? 'only' : 'all'
  await setCurationKey(ctx.institution.id, 'mode', mode)
  captureServerEvent(ctx.userId, 'board_curation_mode_set', { institutionId: ctx.institution.id, region: region.slug, mode })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: mode === 'only' ? 'Only the employers you add show on the board. ' + SOON : 'Every employer shows except the ones you hide. ' + SOON }
}

/** Show or hide one employer. In "only" mode showing adds it to the include list; in "all" mode hiding adds it to the hide list. */
export async function setEmployerOnBoard(slug: string, _prev: BoardResult, f: FormData): Promise<BoardResult> {
  const { ctx, region } = await owner(slug)
  if (!region) return { error: NO_REGION }
  const key = employerKey(str(f, 'name'))
  if (!key) return { error: 'That employer has no name we can match. Pick another.' }
  const show = str(f, 'show') === '1'
  const c = await readInstitutionCuration(ctx.institution.id)
  const listKey = c.mode === 'only' ? 'include' : 'hide'
  const list = c[listKey]
  const add = c.mode === 'only' ? show : !show
  const next = add ? [...new Set([...list, key])] : list.filter((k) => k !== key)
  if (next.length > MAX_LISTED_EMPLOYERS) return { error: `You can list ${MAX_LISTED_EMPLOYERS} employers. Take one off first.` }
  await setCurationKey(ctx.institution.id, listKey, next)
  captureServerEvent(ctx.userId, 'board_employer_set', { institutionId: ctx.institution.id, region: region.slug, employerKey: key, shown: show, mode: c.mode })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: `${show ? 'Shown' : 'Hidden'}. ${SOON}` }
}

export async function pinBoardJob(slug: string, _prev: BoardResult, f: FormData): Promise<BoardResult> {
  const { ctx, region } = await owner(slug)
  if (!region) return { error: NO_REGION }
  const id = str(f, 'id')
  const pin = str(f, 'pin') !== '0'
  const c = await readInstitutionCuration(ctx.institution.id)
  if (pin) {
    const blocked = pinBlocked(c, id)
    if (blocked) return { error: blocked }
  }
  const next = pin ? [...c.pinned, id] : c.pinned.filter((p) => p !== id)
  await setCurationKey(ctx.institution.id, 'pinned', next)
  captureServerEvent(ctx.userId, pin ? 'board_job_pinned' : 'board_job_unpinned', { institutionId: ctx.institution.id, region: region.slug, postingId: id, pinnedCount: next.length })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: pin ? `Pinned to the top of the board. ${SOON}` : `Unpinned. ${SOON}` }
}

export async function setFilledAsk(slug: string, _prev: BoardResult, f: FormData): Promise<BoardResult> {
  const { ctx, region } = await owner(slug)
  if (!region) return { error: NO_REGION }
  const on = str(f, 'on') === '1'
  await setCurationKey(ctx.institution.id, 'filledAsk', on)
  captureServerEvent(ctx.userId, 'board_filled_ask_set', { institutionId: ctx.institution.id, region: region.slug, on })
  revalidatePath(`/i/${slug}`, 'layout')
  return { ok: true, message: on ? 'Employers get one “Filled?” email when a job they posted through the board closes, or after 30 days.' : 'Employers will not be asked.' }
}
