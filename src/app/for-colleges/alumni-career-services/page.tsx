import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { CAREER_SERVICES } from '@/lib/marketing/portal-pages/for-colleges'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(CAREER_SERVICES.seo)

export default function Page() {
  return <OrgPage content={CAREER_SERVICES.content} />
}
