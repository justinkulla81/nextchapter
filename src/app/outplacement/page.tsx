import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { OUTPLACEMENT, OUTPLACEMENT_EXTRAS } from '@/lib/marketing/portal-pages/outplacement'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(OUTPLACEMENT.seo)

// Was /employers before the outplacement and hiring products were separated. /employers is now the overview of the
// three employer sections (Hiring, Employees, Outplacement); this page is the Outplacement section.
export default function OutplacementPage() {
  return <OrgPage content={OUTPLACEMENT.content} extras={OUTPLACEMENT_EXTRAS} />
}
