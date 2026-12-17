import 'server-only'
import { skillSlug } from '@/lib/rankings/awards'
import { readRanking, readRankingIndex } from '@/lib/rankings/store'
import type { RankRow, RankingEdition } from '@/lib/rankings/types'

// A page for each AI skill and tool, built from the newest "all job families" lists. The row's key ("skill:..." or "tool:...") is
// the key its placings are stored under (awards.ts), so the page can show where it ranked each month.

const LISTS = [
  { slug: 'most-requested-ai-skills', kind: 'skill' as const },
  { slug: 'ai-tools-named-most-often', kind: 'tool' as const },
]

export interface SkillPage { kind: 'skill' | 'tool'; row: RankRow; list: RankingEdition; peers: RankRow[] }

async function newest(slug: string): Promise<RankingEdition | null> {
  const x = (await readRankingIndex().catch(() => [])).find((e) => e.slug === slug)
  return x ? readRanking(slug, x.edition).catch(() => null) : null
}

const pageOf = (kind: SkillPage['kind'], list: RankingEdition | null, slug: string): SkillPage | null => {
  const row = list?.rows.find((r) => skillSlug(r.name) === slug)
  return list && row ? { kind, row, list, peers: list.rows.filter((r) => r.key !== row.key).slice(0, 10) } : null
}

export async function loadSkillPage(slug: string): Promise<SkillPage | null> {
  for (const l of LISTS) {
    const page = pageOf(l.kind, await newest(l.slug), slug)
    if (page) return page
  }
  // A skill or tool that dropped out of the newest list keeps its page (linked from emails, search and older lists): show the
  // newest month it was ranked in. At most one board-figure read per older edition, only for these slugs, cached with the page.
  const index = await readRankingIndex().catch(() => [])
  for (const l of LISTS) {
    const editions = index.find((e) => e.slug === l.slug)?.editions.slice(1) ?? []
    for (const edition of editions) {
      const page = pageOf(l.kind, await readRanking(l.slug, edition).catch(() => null), slug)
      if (page) return page
    }
  }
  return null
}

/** Every skill and tool that has a page: the rows of the two lists. */
export async function skillPageSlugs(): Promise<string[]> {
  const lists = await Promise.all(LISTS.map((l) => newest(l.slug)))
  return lists.flatMap((l) => l?.rows.map((r) => skillSlug(r.name)) ?? [])
}
