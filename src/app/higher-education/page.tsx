import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { HIGHER_EDUCATION } from '@/lib/marketing/portal-pages/higher-education'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(HIGHER_EDUCATION.seo)

export default function HigherEducationPage() {
  return <OrgPage content={HIGHER_EDUCATION.content} />
}
