import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { OUTCOMES } from '@/lib/marketing/portal-pages/for-colleges'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(OUTCOMES.seo)

export default function Page() {
  return <OrgPage content={OUTCOMES.content} />
}
