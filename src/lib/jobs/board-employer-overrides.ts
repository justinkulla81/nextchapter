import { boardOf } from './board-reverify-rules'

/**
 * Job boards the crawler files under the wrong employer, and the employer that owns them. The key is boardOf()'s key
 * ("greenhouse:<token>"), or "oracle:<host>/<site>". Only boards whose owner is certain: the board's own name and every listing on it are that employer's.
 *
 * - greenhouse:hillel is Hillel International's board (campus Hillels such as University of Louisville Hillel post on it); ncrawl
 *   filed it under Gratz College, whose own jobs are elsewhere. Fixed 2026-12-21 (prisma/manual/2026-12-21-hillel-board-employer.sql).
 * - oracle:<host>/<site> are Oracle career sites named here by what the site calls itself, checked 2026-12-31. The crawler and
 *   oracle-national-boards.ts had them under Kabbage, the University of Cincinnati, Good Samaritan College of Nursing, Catholic
 *   Theological Union, Brookdale Hospital and the DC government (prisma/manual/2026-12-31-oracle-site-employers.sql).
 *   The import moves each job to the site kept here first (one-address.ts).
 */
const BOARD_EMPLOYER: Record<string, string> = {
  'greenhouse:hillel': 'Hillel International',
  'oracle:egug.fa.us2.oraclecloud.com/cx_1': 'American Express',
  'oracle:eswt.fa.us6.oraclecloud.com/CX_1001': 'UC Health',
  'oracle:fa-evly-saasfaprod1.fa.ocs.oraclecloud.com/CX_1': 'TriHealth',
  'oracle:hcps.fa.us2.oraclecloud.com/CX_1': 'Creighton University',
  'oracle:ibmwjb.fa.ocs.oraclecloud.com/CX_1': 'Brookdale Senior Living',
  'oracle:ertd.fa.us2.oraclecloud.com/CX_1001': 'DeKalb County Georgia',
}

const ORACLE_SITE = /^https:\/\/([^/]+\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/(?:[^/]+\/)?sites\/([^/]+)\//i

/** The employer that owns the board a job's link is on, when the crawler is known to name it wrongly; else null. */
export function boardEmployerOverride(url: string): string | null {
  const oracle = ORACLE_SITE.exec(url)
  const key = oracle ? `oracle:${oracle[1].toLowerCase()}/${oracle[2]}` : boardOf(url)?.key
  return key ? BOARD_EMPLOYER[key] ?? null : null
}
