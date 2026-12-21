import { OrgBoardFrame } from '@/components/regions/OrgBoardFrame'
import { BoardDomainCard } from '@/components/regions/BoardDomainCard'
import { boardChoices, boardFacets, parseBoardFilter, type RegionJob } from '@/lib/regions/region-board'
import { regionBySlug } from '@/lib/regions/regions'
import type { BoardDomain } from '@/lib/regions/board-domain'
import { previewNoop } from './preview-actions'

// The region board on an organization's own address, and the Admin › Branding card, with SAMPLE jobs (made up, for layout only).
// ?plan=FREE shows the credit; ?card=1 shows the admin card in each state.
const LOGO = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#1f5f8b"/><text x="20" y="26" font-size="16" text-anchor="middle" fill="#fff" font-family="sans-serif">1L</text></svg>').toString('base64')

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const region = regionBySlug('louisville-ky')!
  if (sp.card) {
    const noop = previewNoop
    const base: BoardDomain = { host: 'jobs.liveinlou.com', status: 'requested', requestedAt: new Date().toISOString() }
    return (
      <main className="mx-auto max-w-3xl space-y-6 p-6">
        {[null, base, { ...base, status: 'pending_dns' as const, checkedAt: new Date().toISOString(), cnameTarget: 'd1e2f3.vercel-dns-017.com' }, { ...base, status: 'verified' as const }].map((d, i) => (
          <BoardDomainCard key={i} institutionId="preview" domain={d} regionName={region.name} boardUrl="https://launchyournextchapter.com/jobs/region/louisville-ky" credit={sp.plan === 'FREE'} canEdit save={noop} cancel={noop} recheck={noop} />
        ))}
      </main>
    )
  }
  const titles = ['Senior Financial Analyst', 'Registered Nurse, Cardiac ICU', 'Software Engineer II', 'Supply Chain Planner', 'Marketing Manager', 'HR Business Partner']
  const companies = ['Humana', 'Norton Healthcare', 'GE Appliances', 'Brown-Forman', 'Republic Bank', 'UofL Health']
  const all: RegionJob[] = titles.map((t, i) => ({ id: `s${i}`, title: t, company: companies[i], city: i % 3 ? 'Louisville' : 'Jeffersonville', state: i % 3 ? 'KY' : 'IN', county: i % 3 ? '21111' : '18019', industry: region.industries[i].slug, intern: false, ai: i === 2, at: new Date(Date.UTC(2026, 11, 20 - i)).toISOString(), pay: i % 2 ? '$70k–$95k' : null }))
  const filter = parseBoardFilter(region, {})
  const board = { jobs: all.map((j) => ({ ...j, href: `/jobs/${j.id}`, external: false })), fromName: null, facets: boardFacets(all, filter), choices: { ...boardChoices(all, region, filter), industries: region.industries }, total: all.length, regionTotal: 6214, pages: 1 }
  return <OrgBoardFrame org={{ id: 'preview', name: 'One Louisville', logoUrl: LOGO, accentColor: '#1f5f8b', host: 'jobs.liveinlou.com' }} region={region} filter={filter} board={board} credit={sp.plan === 'FREE'} basePath="/dev-preview/org-board" countVisits={false} />
}
