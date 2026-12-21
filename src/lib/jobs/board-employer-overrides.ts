import { boardOf } from './board-reverify-rules'

/**
 * Job boards the crawler files under the wrong employer, and the employer that owns them. The key is boardOf()'s key
 * ("greenhouse:<token>"). Only boards whose owner is certain: the board's own name and every listing on it are that employer's.
 *
 * - greenhouse:hillel is Hillel International's board (campus Hillels such as University of Louisville Hillel post on it); ncrawl
 *   filed it under Gratz College, whose own jobs are elsewhere. Fixed 2026-12-21 (prisma/manual/2026-12-21-hillel-board-employer.sql).
 */
const BOARD_EMPLOYER: Record<string, string> = {
  'greenhouse:hillel': 'Hillel International',
}

/** The employer that owns the board a job's link is on, when the crawler is known to name it wrongly; else null. */
export function boardEmployerOverride(url: string): string | null {
  const key = boardOf(url)?.key
  return key ? BOARD_EMPLOYER[key] ?? null : null
}
