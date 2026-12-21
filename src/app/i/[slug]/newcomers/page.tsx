import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/supabase/get-current-user'
import { AREA_COSTS_SOURCE, costsFor, metroOptions, shortName } from '@/lib/market/area-costs'
import { getMetroStats } from '@/lib/workforce/peer-compare-data'
import { orgMarkets } from '@/lib/workforce/org-markets'
import { shortMetroName } from '@/lib/workforce/org-markets-rules'
import { readLocal } from '@/lib/workforce/local'
import { orgKindOf } from '@/lib/higher-ed/workspaces'
import { publishedView } from '@/lib/newcomers/core'
import { listNewcomerItems } from '@/lib/newcomers/store'
import { heldFeatureOn } from '@/lib/workforce/held-features'
import { NewcomerWelcomeView, type PlaceFigures } from '@/components/newcomers/NewcomerWelcomeView'
import { NextStepBox } from '@/components/capture/NextStepBox'
import { applyNewcomerIncentiveAction, requestNewcomerIntroAction } from './actions'

// The organization's welcome page for people moving to its region (owner, 2026-12-21): its published incentives and resources,
// cost of living and pay after housing next to the mover's city (?from=<CBSA>), its newcomer links and "Talk to <org>".
// Workforce and economic development organizations only. Public; one registration ask (NextStepBox) for signed-out visitors.
//
// Data use: one Institution row, at most 200 narrow NewcomerResource rows (~80 KB), and the metro figures from the hour-long
// shared memo (no read of its own). Costs come from the bundled area-costs file. ~0.1 MB a view: a few hundred views a day
// is under 0.05 GB a day.
export const dynamic = 'force-dynamic'


async function load(slug: string) {
  return prisma.institution.findUnique({ where: { slug }, select: { id: true, name: true, programBrandName: true, logoUrl: true, accentColor: true, isDemo: true, orgType: true, profile: true, enabledFeatures: true } })
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const inst = await load((await params).slug)
  if (!inst) return {}
  const local = readLocal(inst.enabledFeatures)
  const where = local?.label ?? inst.name
  return {
    title: `Moving to ${where.replace(/^the /, '')} | ${inst.name}`,
    description: `Incentives and help for people moving to ${where}, what it costs to live there next to your city, and a person at ${inst.name} to talk to.`,
    robots: inst.isDemo ? { index: false, follow: false } : undefined,
  }
}

export default async function NewcomersPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string }> }) {
  const { slug } = await params
  const { from: fromParam } = await searchParams
  const inst = await load(slug)
  if (!inst || orgKindOf(inst.orgType) !== 'workforce') notFound()
  const fromCbsa = fromParam && /^\d{5}$/.test(fromParam) ? fromParam : null
  const [{ items: listed }, markets, stats, user] = await Promise.all([
    listNewcomerItems(inst.id, { activeOnly: true }),
    orgMarkets(inst).catch(() => ({ region: null, tracked: [] })),
    getMetroStats(),
    getCurrentUser().catch(() => null),
  ])
  // "Apply through <org>" is on hold unless the organization turned it on (src/lib/workforce/held-features.ts); "Am I eligible?" stays.
  const items = heldFeatureOn(inst.enabledFeatures, 'newcomerApplyThrough') ? listed : listed.map((i) => ({ ...i, acceptsApplications: false }))
  const region = markets.region
  const statOf = (cbsa: string | null) => (cbsa ? stats?.metros.find((m) => m.cbsa === cbsa) ?? null : null)
  const figures = (cbsa: string | null): PlaceFigures | null => {
    if (!cbsa) return null
    const c = costsFor({ metroCode: cbsa })
    const s = statOf(cbsa)
    if (!c || (!s && !c.rpp)) return null
    return { name: s ? shortMetroName(s.name) : shortName(c.name).split(/[-/,]/)[0].trim(), rpp: c.rpp ?? null, rent: c.rent ?? null, home: c.home ?? null, payMed: s?.payMed ?? null, payAdj: s?.payAdj ?? null }
  }
  const local = readLocal(inst.enabledFeatures)
  const regionName = local?.label ?? (region ? `the ${shortMetroName(region.name)} region` : inst.name)
  const fromFigures = fromCbsa && fromCbsa !== region?.cbsa ? figures(fromCbsa) : null
  const intro = requestNewcomerIntroAction.bind(null, slug)
  return (
    <NewcomerWelcomeView
      org={{ id: inst.id, name: inst.programBrandName ?? inst.name, logoUrl: inst.logoUrl, accentColor: inst.accentColor }}
      regionName={regionName}
      view={publishedView(items)}
      items={items}
      here={figures(region?.cbsa ?? null)}
      from={fromFigures}
      fromCbsa={fromFigures ? fromCbsa : null}
      options={metroOptions().filter((m) => m.code !== region?.cbsa)}
      sources={`${AREA_COSTS_SOURCE}; BLS Occupational Employment and Wage Statistics (white-collar pay)`}
      intro={intro}
      apply={applyNewcomerIncentiveAction.bind(null, slug)}
      signedIn={user ? { name: (user.user_metadata?.full_name as string | undefined) ?? null, email: user.email ?? null } : null}
      ask={user ? undefined : <NextStepBox audience="seeker" slug={`newcomers_${slug}`} />}
    />
  )
}
