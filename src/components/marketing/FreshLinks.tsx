import { TrackedLink } from '@/components/marketing/TrackedLink'
import { PRIORITY_RANKINGS, PRIORITY_REPORTS, PRIORITY_TOOLS } from '@/lib/seo/priority-links'
import { getBigLayoffLinks, getFreshJobLinks, getFreshLayoffLinks, getRisingSearchLinks, getTopSearchLinks, type FreshLink } from '@/lib/seo/fresh-links'

// Newest layoff pages and job pages as a plain link list. `tone` matches the surface it sits on: 'dark' for the home footer,
// 'light' for /news. Renders nothing when there is nothing to list.

function LinkList({ title, links, placement, tone }: { title: string; links: FreshLink[]; placement: string; tone: 'dark' | 'light' }) {
  if (links.length === 0) return null
  const heading = tone === 'dark' ? 'text-white' : 'text-navy'
  const link = tone === 'dark' ? 'text-white/80 underline-offset-4 hover:text-white hover:underline' : 'text-brand underline-offset-4 hover:underline'
  return (
    <div>
      <h2 className={`text-sm font-semibold ${heading}`}>{title}</h2>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {links.map((l) => (
          <li key={l.href}>
            <TrackedLink prefetch={false} href={l.href} event="fresh_link_clicked" properties={{ kind: l.kind, key: l.key, placement }} className={link}>
              {l.label}
            </TrackedLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

const asLinks = (items: { href: string; label: string }[], kind: FreshLink['kind']): FreshLink[] => items.map((i) => ({ label: i.label, href: i.href, kind, key: i.href }))

// `jobs={false}` leaves out the newest-jobs list and skips its query. The home page does (2026-11-04): jobs are out of the sitemap, so the busiest page does not link them.
export async function FreshLinks({ tone, placement, jobs: showJobs = true }: { tone: 'dark' | 'light'; placement: string; jobs?: boolean }) {
  const [big, layoffs, jobs, rising] = await Promise.all([getBigLayoffLinks(), getFreshLayoffLinks(), showJobs ? getFreshJobLinks() : Promise.resolve([]), getRisingSearchLinks(8)])
  // Most read from search, minus anything already listed above it on the page.
  const shown = new Set([...big, ...layoffs, ...rising].map((l) => l.href))
  const top = await getTopSearchLinks(12, shown)
  return (
    <div className={tone === 'dark' ? 'mt-12 space-y-6 text-left' : 'space-y-6'}>
      <LinkList title="Big layoffs this week" links={big} placement={placement} tone={tone} />
      <LinkList title="Latest layoffs" links={layoffs} placement={placement} tone={tone} />
      <LinkList title="Newest jobs" links={jobs} placement={placement} tone={tone} />
      <LinkList title="Searched for lately" links={rising} placement={placement} tone={tone} />
      <LinkList title="Most read from search" links={top} placement={placement} tone={tone} />
      <LinkList title="Reports and data" links={asLinks(PRIORITY_REPORTS, 'report')} placement={placement} tone={tone} />
      <LinkList title="Free tools" links={asLinks(PRIORITY_TOOLS, 'tool')} placement={placement} tone={tone} />
      <LinkList title="Rankings" links={asLinks(PRIORITY_RANKINGS, 'ranking')} placement={placement} tone={tone} />
    </div>
  )
}

/**
 * The newest layoff pages as a plain link list for the layoff hub. The hub's tracker table is drawn in the browser, so without
 * this list the newest announcements (employers with no WARN filing) have no link a crawler can follow from /layoffs.
 */
export async function LatestLayoffLinks({ limit, placement, tone }: { limit: number; placement: string; tone: 'dark' | 'light' }) {
  const [big, layoffs] = await Promise.all([getBigLayoffLinks(), getFreshLayoffLinks(limit)])
  return (
    <div className="space-y-6">
      <LinkList title="Big layoffs this week" links={big} placement={placement} tone={tone} />
      <LinkList title="Latest layoffs" links={layoffs} placement={placement} tone={tone} />
    </div>
  )
}

/** Pages that already show on the edge of page one, linked with the search as the text. For the layoff hub. */
export async function RisingSearchLinks({ limit, placement, tone, prefixes }: { limit: number; placement: string; tone: 'dark' | 'light'; prefixes?: readonly string[] }) {
  const links = await getRisingSearchLinks(limit, prefixes)
  return <LinkList title="Searched for lately" links={links} placement={placement} tone={tone} />
}

/** "Most read from search" for the footer of every public page (PublicSiteFooter): the pages Google sends the most visitors to. */
export async function TopSearchLinks({ limit, placement, tone }: { limit: number; placement: string; tone: 'dark' | 'light' }) {
  const links = await getTopSearchLinks(limit)
  return <LinkList title="Most read from search" links={links} placement={placement} tone={tone} />
}
