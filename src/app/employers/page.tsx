import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { EMPLOYERS } from '@/lib/marketing/portal-pages/employers'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(EMPLOYERS.seo)

export default function EmployersPage() {
  return <OrgPage content={EMPLOYERS.content} />
}
