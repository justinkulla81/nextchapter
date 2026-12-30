import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { CollegeIntegrationsList } from '@/components/marketing/CollegeIntegrationsList'
import { INTEGRATIONS } from '@/lib/marketing/portal-pages/for-colleges'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(INTEGRATIONS.seo)

export default function Page() {
  return (
    <OrgPage content={INTEGRATIONS.content}>
      <CollegeIntegrationsList />
    </OrgPage>
  )
}
