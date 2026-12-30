import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { RECRUITERS } from '@/lib/marketing/portal-pages/recruiters'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(RECRUITERS.seo)

export default function RecruitersPage() {
  return <OrgPage content={RECRUITERS.content} />
}
