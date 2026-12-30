import type { Metadata } from 'next'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { EMPLOYEES } from '@/lib/marketing/portal-pages/employees'
import { portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(EMPLOYEES.seo)

export default function EmployeesPage() {
  return <OrgPage content={EMPLOYEES.content} />
}
