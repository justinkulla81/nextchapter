import type { Metadata } from 'next'
import { PortalMarketingPage } from '@/components/marketing/PortalMarketingPage'
import { CollegeIntegrationsList } from '@/components/marketing/CollegeIntegrationsList'
import { INTEGRATIONS } from '@/lib/marketing/portal-pages/for-colleges'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(INTEGRATIONS.seo)

export default function Page() {
  return <PortalMarketingPage look="audience" content={{ ...INTEGRATIONS.content, proof: { kind: 'live', node: <CollegeIntegrationsList /> } }} />
}
