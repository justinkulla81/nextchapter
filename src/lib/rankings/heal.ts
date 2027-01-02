import 'server-only'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { fillEntry, indexGaps } from '@/lib/rankings/index-gaps'
import { readPlaceRanksRaw, readRanking, readRankingIndexNow, rebuildAwardBook, storedEditions, writePlaceRanks, writeRankingIndex } from '@/lib/rankings/store'
import type { PlaceRanks, RankingEdition } from '@/lib/rankings/types'

/**
 * Puts stored editions back into the index when a build's entries were lost. On 2026-12-02 each group of a run started from a
 * five-minute-old copy of the index, so 510 lists were stored and 204 showed. Runs hourly with rankings-refresh: normally it reads
 * the keys and the index (~0.3 MB) and stops. After a loss it reads the missing editions, and rebuilds the awards (~25 MB, once).
 */
export async function healRankingIndex(now = new Date()): Promise<{ lists: number; editions: number; skipped?: string }> {
  // A monthly run in progress is about to write the same rows.
  const running = await prisma.cronRun.findFirst({ where: { job: 'rankings', status: 'RUNNING', startedAt: { gt: new Date(now.getTime() - 15 * 60_000) } }, select: { id: true } })
  if (running) return { lists: 0, editions: 0, skipped: 'rankings is running' }

  const stored = await storedEditions()
  const before = await readRankingIndexNow()
  const gaps = indexGaps(before, stored)
  if (!gaps.size) return { lists: 0, editions: 0 }

  const newest = new Map<string, RankingEdition>()
  for (const x of before) {
    const last = gaps.get(x.slug)?.slice().sort().at(-1)
    if (!last || last < x.edition) continue
    const e = await readRanking(x.slug, last)
    // An edition that cannot be read stays out of the index, so the next run tries it again.
    if (e) newest.set(x.slug, e)
    else gaps.delete(x.slug)
  }
  await writeRankingIndex((await readRankingIndexNow()).map((x) => (gaps.has(x.slug) ? fillEntry(x, gaps.get(x.slug)!, newest.get(x.slug) ?? null) : x)))

  // The place pages' rank lines, for the lists whose newest edition changed.
  const ranks: PlaceRanks = {}
  for (const [k, list] of Object.entries(await readPlaceRanksRaw())) {
    const keep = list.filter((r) => !newest.has(r.slug))
    if (keep.length) ranks[k] = keep
  }
  for (const e of newest.values()) {
    if (e.placeNoun !== 'cities' && e.placeNoun !== 'counties') continue
    for (const r of e.rows.slice(0, 25)) (ranks[r.key] ??= []).push({ slug: e.slug, title: e.title, rank: r.rank, valueLabel: r.valueLabel, places: e.rows.length })
  }
  for (const list of Object.values(ranks)) list.sort((a, b) => a.rank - b.rank)
  await writePlaceRanks(ranks)
  await rebuildAwardBook()

  for (const slug of gaps.keys()) {
    revalidatePath(`/rankings/${slug}`)
    revalidatePath(`/rankings/${slug}/latest.json`)
    revalidatePath(`/rankings/${slug}/latest.csv`)
  }
  revalidatePath('/rankings')
  revalidatePath('/rankings/topic/[family]', 'page')
  revalidatePath('/rankings/[slug]/[edition]', 'page')
  revalidatePath('/rankings/archive')
  revalidatePath('/rankings/archive/[edition]', 'page')
  return { lists: gaps.size, editions: [...gaps.values()].reduce((n, l) => n + l.length, 0) }
}
