import 'server-only'
import { createHash } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { liveBoardWhere, type BoardShortlist, type BridgeInfo } from '@/lib/jobs/board-shortlist'
import { loadBreadthClassifier, loadJobSocsFor } from '@/lib/jobs/search-breadth-server'
import { loadDismissRules } from '@/lib/jobs/job-dismiss-server'
import { excerptOf } from '@/lib/jobs/posting-text'
import { normalizeOrgName } from '@/lib/text/org-name-match'

// The last job list a member was shown, so Find a job opens at once on a server that holds no board yet (loading and ranking
// ~440k jobs there takes 14-25 s, 2026-12-29). Only ids and totals are kept, one row a member (MemberJobList). On the way out
// every job is read again: closed or expired ones, and ones the member has passed on since, are left out. The page builds a new
// list after its response and stores it here; SavedListNotice offers it when it differs.

/** Older than this and the page builds the list instead: too many of its jobs will have closed. */
const MAX_AGE_MS = 14 * 24 * 60 * 60_000
/** A list this new is shown as it is, with no new one built behind it. */
export const SAVED_LIST_FRESH_MS = 15 * 60_000
/** Fewer of its jobs still open than this share, and the page builds the list instead. */
const MIN_OPEN_SHARE = 0.5

type Breadth = BoardShortlist['breadth']

/** What is stored: a BoardShortlist without its job rows, classifier and dismissal rules. */
export interface SavedJobListData {
  v: 1
  ids: string[]
  totals: Pick<BoardShortlist, 'openTotal' | 'freshOpenTotal' | 'lowCompetitionOpenTotal' | 'countByWorkType' | 'keptCounts' | 'sourceCounts'>
  /** Only the companies on the list: the whole map is tens of thousands of names. */
  companies: [string, number][]
  breadth: Omit<Breadth, 'bridges' | 'classifier'>
  bridges: [string, BridgeInfo][]
  dismissHidden: number
}

export interface SavedJobList {
  board: BoardShortlist
  savedAt: Date
}

/** Everything that decides which jobs the member sees, as one short key: a list saved under another key is not shown. */
export function jobListKey(parts: Record<string, unknown>): string {
  const sorted = Object.keys(parts).sort().map((k) => [k, parts[k] ?? null])
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex').slice(0, 32)
}

export function encodeJobList(board: BoardShortlist): SavedJobListData {
  const { bridges, classifier: _classifier, ...breadth } = board.breadth
  const names = new Set(board.open.map((p) => normalizeOrgName(p.companyName)))
  return {
    v: 1,
    ids: board.open.map((p) => p.id),
    totals: {
      openTotal: board.openTotal,
      freshOpenTotal: board.freshOpenTotal,
      lowCompetitionOpenTotal: board.lowCompetitionOpenTotal,
      countByWorkType: board.countByWorkType,
      keptCounts: board.keptCounts,
      sourceCounts: board.sourceCounts,
    },
    companies: [...names].flatMap((n): [string, number][] => (board.countByCompany.has(n) ? [[n, board.countByCompany.get(n)!]] : [])),
    breadth,
    bridges: [...bridges],
    dismissHidden: board.dismiss.hidden,
  }
}

/** The saved list as a board view, with only the jobs in `rows` (read just now, still open); null when too few are left. Pure. */
export function decodeJobList(
  data: SavedJobListData,
  rows: BoardShortlist['open'],
  classifier: Breadth['classifier'],
  rules: BoardShortlist['dismiss']['rules']
): BoardShortlist | null {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const open = data.ids.map((id) => byId.get(id)).filter((p): p is BoardShortlist['open'][number] => !!p && !rules?.hidden(p))
  if (open.length === 0 || open.length < data.ids.length * MIN_OPEN_SHARE) return null
  const shown = new Set(open.map((p) => p.id))
  return {
    ...data.totals,
    open,
    locked: [],
    lockedTotal: 0,
    openTotal: Math.max(open.length, data.totals.openTotal - (data.ids.length - open.length)),
    countByCompany: new Map(data.companies),
    breadth: { ...data.breadth, bridges: new Map(data.bridges.filter(([id]) => shown.has(id))), classifier },
    dismiss: { hidden: data.dismissHidden, rules },
  }
}

/** The member's saved list, checked against the jobs open now. Null (build it) when there is none for this view, or anything fails. */
export async function loadSavedJobList(
  candidate: NonNullable<Parameters<typeof loadBreadthClassifier>[0]> & { id: string },
  viewKey: string
): Promise<SavedJobList | null> {
  try {
    const saved = await prisma.memberJobList.findUnique({ where: { candidateId: candidate.id } })
    if (!saved || saved.viewKey !== viewKey || Date.now() - saved.savedAt.getTime() > MAX_AGE_MS) return null
    const data = saved.data as unknown as SavedJobListData
    if (data?.v !== 1 || !Array.isArray(data.ids) || data.ids.length === 0) return null
    const occupations = loadJobSocsFor(data.ids)
    const [rows, classifier, rules] = await Promise.all([
      prisma.exclusiveJobPosting.findMany({ where: { AND: [liveBoardWhere(), { id: { in: data.ids } }] } }),
      data.breadth.marketSize === null ? null : loadBreadthClassifier(candidate, occupations),
      loadDismissRules(candidate.id, undefined, occupations),
    ])
    const board = decodeJobList(data, rows.map((p) => ({ ...p, description: excerptOf(p.description) })), classifier, rules)
    return board ? { board, savedAt: saved.savedAt } : null
  } catch (error) {
    console.error('Saved job list unavailable, building it:', error)
    return null
  }
}

/** Stores the list a member was just shown (or one built behind a saved one). An empty list is not kept. */
export async function saveJobList(candidateId: string, viewKey: string, board: BoardShortlist): Promise<void> {
  if (board.open.length === 0) return
  const row = { viewKey, savedAt: new Date(), data: encodeJobList(board) as unknown as Prisma.InputJsonValue }
  await prisma.memberJobList
    .upsert({ where: { candidateId }, create: { candidateId, ...row }, update: row })
    .catch((error) => console.error('Saved job list not stored:', error))
}
