import type { RankingEdition, RankingIndexEntry } from '@/lib/rankings/types'

// Finds editions that are stored but missing from the index, and puts them back. Pure.

/** Per list in the index, the stored editions its entry does not name. A stored list with no entry was retired, so it is left out. */
export function indexGaps(index: RankingIndexEntry[], stored: { slug: string; edition: string }[]): Map<string, string[]> {
  const known = new Map(index.map((x) => [x.slug, new Set(x.editions)]))
  const gaps = new Map<string, string[]>()
  for (const { slug, edition } of stored) {
    const have = known.get(slug)
    if (have && !have.has(edition)) gaps.set(slug, [...(gaps.get(slug) ?? []), edition])
  }
  return gaps
}

/** The entry with its missing editions added; when one of them is the newest, the entry describes that edition (`newest`). */
export function fillEntry(x: RankingIndexEntry, missing: string[], newest: RankingEdition | null): RankingIndexEntry {
  const editions = [...new Set([...x.editions, ...missing])].sort().reverse()
  if (!newest || newest.edition !== editions[0] || newest.edition === x.edition || !newest.rows.length) return { ...x, editions }
  return {
    ...x, editions, edition: newest.edition, title: newest.title, family: newest.family, measure: newest.measure,
    scopeKind: newest.scope.kind, scopeId: newest.scope.id, scopeName: newest.scope.name,
    topName: newest.rows[0].name, topValueLabel: newest.rows[0].valueLabel, places: newest.rows.length,
  }
}
