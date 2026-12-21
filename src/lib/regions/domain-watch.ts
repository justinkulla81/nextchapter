// Custom web address safety (owner, 2026-12-21). The proxy serves any host that is not one of ours (OUR_HOSTS in board-domain.ts)
// as an organization's board, so a domain added to the Vercel project for anything else must be in OUR_HOSTS, or it shows a board's
// "not connected" page. Two checks keep that from breaking quietly: src/test/project-domains.test.ts (every domain in
// project-domains.json is ours) and the weekly project-domain-watch cron (every domain Vercel lists is ours or a known board
// address). Pure: no network or database.

import { bareHost, isBoardHost } from './board-domain'
import projectDomains from './project-domains.json'

export const PROJECT_DOMAINS: readonly string[] = projectDomains.domains

/** Domains on the Vercel project that OUR_HOSTS does not cover and no organization holds as its board address. */
export function uncoveredDomains(vercelDomains: readonly string[], boardHosts: readonly string[]): string[] {
  const boards = new Set(boardHosts.map((h) => bareHost(h)))
  return [...new Set(vercelDomains.map((d) => bareHost(d)))].filter((d) => d && isBoardHost(d) && !boards.has(d)).sort()
}
