import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { OUTPLACEMENT } from '@/lib/marketing/portal-pages/outplacement'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(OUTPLACEMENT.seo)

export default function OutplacementPage() {
  return <OrgPage content={OUTPLACEMENT.content} />
}
