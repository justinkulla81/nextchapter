import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { COACHES } from '@/lib/marketing/portal-pages/coaches'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(COACHES.seo)

export default function CoachesPage() {
  return <OrgPage content={COACHES.content} />
}
