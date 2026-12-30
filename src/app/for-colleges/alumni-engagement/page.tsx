import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { ENGAGEMENT } from '@/lib/marketing/portal-pages/for-colleges'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(ENGAGEMENT.seo)

export default function Page() {
  return <OrgPage content={ENGAGEMENT.content} />
}
