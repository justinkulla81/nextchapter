import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { WorkforceNumbers } from '@/components/organizations/WorkforceNumbers'
import { WORKFORCE } from '@/lib/marketing/portal-pages/workforce'
import { portalMetadata } from '@/lib/marketing/portal-seo'

// The live numbers are cached for a day (src/lib/marketing/workforce-numbers.ts).
export const revalidate = 21600 // 6 hours: was hourly; every regeneration is a billed ISR write

export const metadata: Metadata = portalMetadata(WORKFORCE.seo)

export default function GovernmentWorkforcePage() {
  return (
    <OrgPage content={WORKFORCE.content}>
      <WorkforceNumbers page={WORKFORCE.content.analyticsKey} />
    </OrgPage>
  )
}
