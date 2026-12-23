// The campaign part of the Monday email workforce organizations already get (src/lib/workforce/peer-alerts.ts): last week's visits
// and sign-ups for each of the organization's campaign links. Only when there was activity. Pure (no database).

import { reportCountText } from '@/lib/privacy/reporting'

export type CampaignWeekCounts = Map<string, { visits: number; signups: number }>

/** The lines for one organization, or null when none of its links had a visit or a sign-up last week. */
export function campaignWeekLines(links: { key: string; label: string }[], counts: CampaignWeekCounts | undefined, reportUrl: string): { lines: string[]; visits: number; signups: number } | null {
  if (!counts?.size) return null
  const rows = links.map((l) => ({ label: l.label, ...(counts.get(l.key) ?? { visits: 0, signups: 0 }) })).filter((r) => r.visits > 0 || r.signups > 0)
  if (!rows.length) return null
  rows.sort((a, b) => b.visits - a.visits || b.signups - a.signups)
  const visits = rows.reduce((n, r) => n + r.visits, 0)
  const signups = rows.reduce((n, r) => n + r.signups, 0)
  const plural = (n: number, one: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}s`}`
  return {
    visits,
    signups,
    lines: [
      'Your campaign links last week:',
      '',
      // Sign-ups follow the Campaign report's privacy rule: a small count reads "Fewer than 10".
      ...rows.slice(0, 8).map((r) => `• ${r.label}: ${plural(r.visits, 'visit')}, ${r.signups === 0 ? 'no sign-ups' : `${reportCountText(r.signups)} sign-up${r.signups === 1 ? '' : 's'}`}`),
      ...(rows.length > 8 ? [`• and ${rows.length - 8} more links`] : []),
      '',
      `Every link, with cost per sign-up: ${reportUrl}`,
    ],
  }
}

/** Grouped rows (institutionId, link, event, n) into counts per organization and link. */
export function groupCampaignWeek(rows: { org: string; link: string; event: string; n: number | bigint }[]): Map<string, CampaignWeekCounts> {
  const out = new Map<string, CampaignWeekCounts>()
  for (const r of rows) {
    const m = out.get(r.org) ?? new Map()
    const c = m.get(r.link) ?? { visits: 0, signups: 0 }
    if (r.event === 'campaign_link_visited') c.visits += Number(r.n)
    else c.signups += Number(r.n)
    m.set(r.link, c)
    out.set(r.org, m)
  }
  return out
}
