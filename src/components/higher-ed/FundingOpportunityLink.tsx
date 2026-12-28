'use client'

import { posthog } from '@/lib/posthog/client'

/** A grant's source page, counted when opened (funding_opportunity_opened). */
export function FundingOpportunityLink({ href, opportunityId, source, institutionId, children }: { href: string; opportunityId: string; source: string; institutionId: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => posthog.capture('funding_opportunity_opened', { institutionId, opportunityId, source, where: 'wfhub_region_funding' })}
      className="font-medium underline-offset-2 hover:underline"
    >
      {children}
    </a>
  )
}
