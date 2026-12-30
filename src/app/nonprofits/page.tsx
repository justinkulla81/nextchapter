import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { NONPROFITS } from '@/lib/marketing/portal-pages/nonprofits'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(NONPROFITS.seo)

export default function NonprofitsPage() {
  return <OrgPage content={NONPROFITS.content} />
}
