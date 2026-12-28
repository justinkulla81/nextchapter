import { TrackedLink } from '@/components/marketing/TrackedLink'
import { LINK } from '@/components/seo/SeoPage'

/**
 * A content link (not a second ask) from the economic development directory to the page written for those organizations
 * (https://launchyournextchapter.com/for-economic-development). The page's one ask stays the box at the top.
 */
export function EdoOfferLink({ from }: { from: 'org_page' | 'directory_index' | 'directory_state' }) {
  return (
    <p className="mt-3 text-sm">
      <TrackedLink href="/for-economic-development" event="edo_offer_link_clicked" properties={{ from }} className={LINK}>
        What NextChapter offers economic development organizations →
      </TrackedLink>
    </p>
  )
}
