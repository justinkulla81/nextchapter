'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import { addCompetitorBoard, refreshCompetitorBoard } from '@/lib/vision/competitor-boards'
import { BOARD_PLATFORMS, parseStates, type BoardPlatform } from '@/lib/vision/competitor-boards-core'

const PAGE = '/support/admin/vision/competitors/boards'

/** The competitor card each platform belongs to. */
const PLATFORM_COMPETITOR: Record<BoardPlatform, string[]> = { GETRO: ['findem', 'getro'], CAVUNO: ['cavuno'], JBOARD: ['jboard'] }

export interface AddBoardState {
  error?: string
  message?: string
  values?: { platform: string; organization: string; url: string; states: string }
}

export async function addBoardAction(_prev: AddBoardState, formData: FormData): Promise<AddBoardState> {
  const admin = await requireAdmin()
  const values = {
    platform: String(formData.get('platform') ?? ''),
    organization: String(formData.get('organization') ?? ''),
    url: String(formData.get('url') ?? ''),
    states: String(formData.get('states') ?? ''),
  }
  const platform = values.platform as BoardPlatform
  if (!BOARD_PLATFORMS.includes(platform)) return { error: 'Choose the software the board runs on: Getro, Cavuno or JBoard.', values }
  const states = parseStates(values.states)
  if (states.length === 0) return { error: 'Add the state or states the board covers, as two-letter codes (for example MI or OH, IN). Its employers are read only for jobs there.', values }
  const competitor = await prisma.productCompetitor.findFirst({
    where: { OR: PLATFORM_COMPETITOR[platform].map((n) => ({ name: { contains: n, mode: 'insensitive' as const } })) },
    select: { id: true },
  })
  if (!competitor) return { error: `There is no competitor card for ${platform.toLowerCase()} yet. Add it on the competitors page first.`, values }
  const r = await addCompetitorBoard({ competitorId: competitor.id, platform, organization: values.organization, url: values.url, states })
  if (!r.ok) return { error: r.error, values }
  captureServerEvent(admin.id, 'competitor_board_added', { boardId: r.boardId, competitorId: competitor.id, platform, created: r.created, jobCount: r.read.jobCount ?? null, read: r.read.ok })
  revalidatePath(PAGE)
  const what = r.read.ok
    ? `Read it: ${r.read.jobCount?.toLocaleString('en-US')} jobs from ${r.read.employers} employers; ${r.read.identified} employers' own job systems found so far (the rest on the weekly run).`
    : `It could not be read yet: ${r.read.error}. It stays on the list and is tried again every week.`
  return { message: `${r.created ? 'Added' : 'Already on the list'}. ${what}` }
}

export async function readBoardNowAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin()
  const boardId = String(formData.get('boardId') ?? '')
  if (!boardId) return
  const r = await refreshCompetitorBoard(boardId, { identifyLimit: 20, deadline: Date.now() + 40_000 })
  captureServerEvent(admin.id, 'competitor_board_read_now', { boardId, ok: r.ok, jobCount: r.jobCount ?? null, identified: r.identified })
  revalidatePath(PAGE)
}
