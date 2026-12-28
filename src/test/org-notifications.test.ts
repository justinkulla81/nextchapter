import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '@prisma/client'

// The org feed (src/lib/notifications/org-notifications.ts): dedupe, fail-soft when the table is missing, the cursor endpoint,
// and the WARN region match for the organization's own region and its tracked markets.

type Row = { id: string; institutionId: string; kind: string; title: string; body: string; href: string; dedupeKey: string; priority: string; meta: unknown; createdAt: Date; readAt: Date | null; dismissedAt: Date | null }
const db: { rows: Row[]; missing: boolean } = { rows: [], missing: false }
const missing = () => new Prisma.PrismaClientKnownRequestError('The table `public.OrgNotification` does not exist in the current database.', { code: 'P2021', clientVersion: 'test' })

const findMany = vi.fn(async (args: { where: { institutionId: string; createdAt?: { gt?: Date; gte?: Date }; dismissedAt?: null }; orderBy: { createdAt: 'asc' | 'desc' }; take: number }) => {
  if (db.missing) throw missing()
  const w = args.where
  const rows = db.rows
    .filter((r) => r.institutionId === w.institutionId && r.dismissedAt === null)
    .filter((r) => !w.createdAt?.gt || r.createdAt > w.createdAt.gt)
    .filter((r) => !w.createdAt?.gte || r.createdAt >= w.createdAt.gte)
    .sort((a, b) => (args.orderBy.createdAt === 'asc' ? +a.createdAt - +b.createdAt : +b.createdAt - +a.createdAt))
  return rows.slice(0, args.take)
})

vi.mock('@/lib/prisma', () => ({
  prisma: {
    orgNotification: {
      createMany: vi.fn(async ({ data }: { data: Omit<Row, 'id' | 'readAt' | 'dismissedAt' | 'createdAt' | 'meta'>[] & { createdAt?: Date; meta?: unknown }[] }) => {
        if (db.missing) throw missing()
        let count = 0
        for (const d of data as (Row & { createdAt?: Date })[]) {
          if (db.rows.some((r) => r.institutionId === d.institutionId && r.dedupeKey === d.dedupeKey)) continue
          db.rows.push({ ...d, id: `n${db.rows.length + 1}`, meta: d.meta ?? null, createdAt: d.createdAt ?? new Date(), readAt: null, dismissedAt: null })
          count++
        }
        return { count }
      }),
      findMany: (a: Parameters<typeof findMany>[0]) => findMany(a),
      updateMany: vi.fn(async () => {
        if (db.missing) throw missing()
        return { count: 0 }
      }),
    },
    $queryRaw: vi.fn(async () => {
      if (db.missing) throw missing()
      return [{ n: db.rows.filter((r) => r.readAt === null && r.dismissedAt === null).length }]
    }),
  },
}))
const captured: { event: string; props: Record<string, unknown> }[] = []
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: (_id: string, event: string, props: Record<string, unknown>) => captured.push({ event, props }) }))

const access = { current: null as unknown }
vi.mock('@/lib/higher-ed/access', () => ({ getInstitutionAccess: async () => access.current }))

import { listOrgFeed, notifyOrg, orgFeedSince, parseCursor } from '@/lib/notifications/org-notifications'
import { GET } from '@/app/i/[slug]/notifications/route'
import { campaignText, isMilestone, jobsCountText, layoffText, metroAreas, noticeMatch, regionJobCount, statesOf } from '@/lib/notifications/org-feed-rules'
import { defaultPriority, matchesFilter, ORG_FEED_FILTERS, AI_BUDGET_KINDS, AI_BUDGET_HREF } from '@/lib/notifications/org-feed-kinds'
import { regionFromProfileAreas } from '@/lib/warn/region-export-rules'
import countyNames from '@/lib/notifications/data/county-names.json'
import metroCompare from '@/lib/workforce/data/metro-compare.json'

const METROS = (metroCompare as { metros: { c: string; n: string; f: string[] }[] }).metros

beforeEach(() => {
  db.rows = []
  db.missing = false
  captured.length = 0
})

describe('notifyOrg', () => {
  it('writes an event once: the same dedupeKey for the same organization never lands twice', async () => {
    const n = { kind: 'layoff' as const, title: 'Acme: 120 jobs cut', href: '/hub/layoffs', dedupeKey: 'layoff:w1' }
    expect(await notifyOrg('org1', n)).toBe(true)
    expect(await notifyOrg('org1', n)).toBe(false)
    expect(await notifyOrg('org2', n)).toBe(true) // another organization gets its own
    expect(db.rows).toHaveLength(2)
    expect(captured.filter((c) => c.event === 'org_notification_created')).toHaveLength(2)
    expect(captured[0].props).toMatchObject({ institutionId: 'org1', kind: 'layoff', priority: 'action' })
  })

  it('refuses links off the site', async () => {
    expect(await notifyOrg('org1', { kind: 'funding', title: 'x', href: 'https://evil.example', dedupeKey: 'a' })).toBe(false)
    expect(await notifyOrg('org1', { kind: 'funding', title: 'x', href: '//evil.example', dedupeKey: 'b' })).toBe(false)
    expect(db.rows).toHaveLength(0)
  })

  it('gives action items priority action by default', () => {
    expect(defaultPriority('layoff')).toBe('action')
    expect(defaultPriority('job_waiting')).toBe('action')
    expect(defaultPriority('relocator_intro')).toBe('action')
    expect(defaultPriority('ai_budget_80')).toBe('normal')
    for (const k of ['ai_budget_100', 'ai_downshifted', 'ai_overage_block', 'ai_budget_paused']) expect(defaultPriority(k)).toBe('action')
    expect(defaultPriority('member_joined')).toBe('normal')
  })
})

describe('fail-soft when the table is missing (deploy before the SQL)', () => {
  it('reads as an empty, unavailable feed and writes nothing, without throwing', async () => {
    db.missing = true
    await expect(notifyOrg('org1', { kind: 'layoff', title: 't', href: '/hub/layoffs', dedupeKey: 'k' })).resolves.toBe(false)
    await expect(listOrgFeed('org1', '/i/demo')).resolves.toEqual({ items: [], unread: 0, available: false })
    await expect(orgFeedSince('org1', '/i/demo', new Date())).resolves.toEqual({ items: [], available: false })
  })
})

describe('the cursor endpoint (/i/[slug]/notifications)', () => {
  const req = (q = '') => ({ nextUrl: new URL(`https://x.test/i/demo/notifications${q}`) }) as unknown as Parameters<typeof GET>[0]
  const params = { params: Promise.resolve({ slug: 'demo' }) }

  it('refuses a signed-out visitor and a login without Talent Hub', async () => {
    access.current = 'signed-out'
    expect((await GET(req(), params)).status).toBe(401)
    access.current = { workspaces: ['candidate'], institution: { id: 'org1', orgType: 'ECONOMIC_DEVELOPMENT' } }
    expect((await GET(req(), params)).status).toBe(403)
  })

  it('returns only rows newer than the cursor, oldest first, at most 20, with the portal base on each link', async () => {
    access.current = { workspaces: ['hub'], institution: { id: 'org1', orgType: 'ECONOMIC_DEVELOPMENT' } }
    const t0 = Date.now() - 3_600_000
    for (let i = 0; i < 30; i++) await notifyOrg('org1', { kind: 'member_joined', title: `p${i}`, href: '/hub/participants', dedupeKey: `m${i}`, createdAt: new Date(t0 + i * 1000) })
    await notifyOrg('other', { kind: 'member_joined', title: 'not mine', href: '/hub/participants', dedupeKey: 'x', createdAt: new Date() })
    const cursor = new Date(t0 + 4 * 1000).toISOString() // p0..p4 already held
    const res = await GET(req(`?after=${encodeURIComponent(cursor)}`), params)
    expect(res.headers.get('cache-control')).toContain('no-store')
    const body = (await res.json()) as { items: { title: string; href: string }[] }
    expect(body.items).toHaveLength(20)
    expect(body.items[0].title).toBe('p5')
    expect(body.items.every((i) => i.title !== 'not mine')).toBe(true)
    expect(body.items[0].href).toMatch(/\/hub\/participants$/)
    expect(body.items[0].href.startsWith('/')).toBe(true)
    // One indexed read for the poll: institutionId + createdAt > cursor, bounded.
    const last = findMany.mock.calls.at(-1)![0]
    expect(last.where.institutionId).toBe('org1')
    expect(last.take).toBe(20)
  })

  it('without a cursor returns the latest 10 and the unread count', async () => {
    access.current = { workspaces: ['hub'], institution: { id: 'org1', orgType: 'WORKFORCE_BOARD' } }
    for (let i = 0; i < 12; i++) await notifyOrg('org1', { kind: 'funding', title: `f${i}`, href: '/workforce-hub/grantlist', dedupeKey: `f${i}`, createdAt: new Date(Date.now() - (12 - i) * 1000) })
    const body = (await (await GET(req(), params)).json()) as { items: { title: string }[]; unread: number }
    expect(body.items).toHaveLength(10)
    expect(body.items[0].title).toBe('f11')
    expect(body.unread).toBe(12)
  })

  it('reads a cursor safely', () => {
    const now = new Date('2026-12-21T12:00:00Z')
    expect(parseCursor('nonsense', now)).toBeNull()
    expect(parseCursor('2026-10-01T00:00:00Z', now)).toBeNull() // older than 30 days: start over
    expect(parseCursor('2027-01-01T00:00:00Z', now)).toEqual(now) // the future is now
    expect(parseCursor('2026-12-21T11:00:00.000Z', now)?.toISOString()).toBe('2026-12-21T11:00:00.000Z')
  })
})

describe('WARN region matching', () => {
  const own = regionFromProfileAreas([{ state: 'KY', counties: ['Jefferson', 'Oldham'] }, { state: 'IN', counties: ['Clark County'] }])
  const louisville = { cbsa: '31140', name: 'Louisville/Jefferson County, KY-IN', areas: metroAreas('31140', METROS, countyNames as Record<string, string>) }
  const nashville = { cbsa: '34980', name: 'Nashville', areas: metroAreas('34980', METROS, countyNames as Record<string, string>) }

  it('matches a notice in a county of the region, and not one in another county of the same state', () => {
    expect(noticeMatch({ state: 'KY', county: 'Jefferson County' }, { own, tracked: [] })).toEqual({ via: 'region' })
    expect(noticeMatch({ state: 'IN', county: 'Clark' }, { own, tracked: [] })).toEqual({ via: 'region' })
    expect(noticeMatch({ state: 'KY', county: 'Fayette' }, { own, tracked: [] })).toBeNull()
    expect(noticeMatch({ state: 'OH', county: 'Jefferson' }, { own, tracked: [] })).toBeNull()
    expect(noticeMatch({ state: null, county: null }, { own, tracked: [] })).toBeNull()
  })

  it('turns a tracked market into its counties by state, and matches a notice there', () => {
    expect(louisville.areas.find((a) => a.state === 'KY')?.counties).toContain('jefferson')
    expect(louisville.areas.find((a) => a.state === 'IN')?.counties).toContain('clark')
    expect(nashville.areas.find((a) => a.state === 'TN')?.counties).toContain('davidson')
    expect(noticeMatch({ state: 'TN', county: 'Davidson' }, { own, tracked: [nashville] })).toEqual({ via: 'market', cbsa: '34980', name: 'Nashville' })
    expect(noticeMatch({ state: 'TN', county: 'Shelby' }, { own, tracked: [nashville] })).toBeNull()
    expect(metroAreas('00000', METROS, countyNames as Record<string, string>)).toEqual([])
  })

  it('reads notices only from the states the organizations need', () => {
    expect(statesOf([{ own, tracked: [nashville] }, { own: [], tracked: [] }])).toEqual(['IN', 'KY', 'TN'])
  })

  it('says why a layoff is in the feed', () => {
    const t = layoffText({ employer: 'Acme', employees: 120, county: 'Jefferson County', state: 'KY', noticeDate: new Date('2026-12-18T00:00:00Z') }, { via: 'region' })
    expect(t.title).toBe('Acme: 120 jobs cut in Jefferson County, KY')
    expect(t.body).toMatch(/^In your region\. Filed 2026-12-18\./)
    expect(layoffText({ employer: 'B', employees: null, county: null, state: 'TN', noticeDate: null }, { via: 'market', cbsa: '34980', name: 'Nashville' }).body).toMatch(/^In Nashville, a market you track\./)
  })

  it('sums county job counts over the region', () => {
    const byFips = new Map([['21111', 4000], ['21185', 300], ['21067', 999]])
    expect(regionJobCount(own, byFips, countyNames as Record<string, string>)).toBe(4300)
    expect(regionJobCount(regionFromProfileAreas([{ state: 'KY', counties: [] }]), byFips, countyNames as Record<string, string>)).toBeNull()
  })
})

describe('milestones, counts and filters', () => {
  it('marks the first, 10th, 50th, 100th and every 100th', () => {
    expect([1, 2, 9, 10, 11, 50, 99, 100, 150, 200].filter(isMilestone)).toEqual([1, 10, 50, 100, 200])
    expect(campaignText('visit', 'Spring ad', 1).title).toBe('First visit on “Spring ad”')
    expect(campaignText('signup', 'Spring ad', 10).title).toBe('“Spring ad” reached 10 sign-ups')
  })

  it('mentions a job count change only when it is worth it', () => {
    expect(jobsCountText(4210, 4200, 'Louisville')).toBeNull()
    expect(jobsCountText(4300, 4200, 'Louisville')?.title).toBe('4,300 open jobs in Louisville, up 100 since yesterday')
    expect(jobsCountText(4100, 4200, 'Louisville')?.title).toMatch(/down 100/)
    expect(jobsCountText(4200, null, 'Louisville')?.title).toBe('4,200 open jobs in Louisville')
  })

  it('files each kind under its filter, and AI budget notices under Needs you', () => {
    expect(ORG_FEED_FILTERS.map((f) => f.label)).toEqual(['All', 'Needs you', 'Layoffs', 'Jobs', 'People', 'Campaigns', 'Funding'])
    expect(matchesFilter({ kind: 'layoff', priority: 'action' }, 'layoffs')).toBe(true)
    expect(matchesFilter({ kind: 'layoff', priority: 'action' }, 'action')).toBe(true)
    expect(matchesFilter({ kind: 'job_live', priority: 'normal' }, 'action')).toBe(false)
    expect(matchesFilter({ kind: 'campaign_signup', priority: 'normal' }, 'campaigns')).toBe(true)
    for (const k of AI_BUDGET_KINDS) expect(matchesFilter({ kind: k, priority: defaultPriority(k) }, 'action')).toBe(true)
    expect(AI_BUDGET_HREF.startsWith('/')).toBe(true)
  })
})
