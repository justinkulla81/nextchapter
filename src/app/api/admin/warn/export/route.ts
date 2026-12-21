import type { NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin/auth'
import { handleWarnExport } from '@/lib/warn/region-export'

export const dynamic = 'force-dynamic'

// Admin › Layoff notices › Export by region: WARN notices for any states (and optional counties) and dates, as CSV or JSON.
// Bounded read (src/lib/warn/region-export.ts): the states and dates asked for, dismissed rows left out, at most 5,000 rows.
export async function GET(request: NextRequest) {
  const admin = await requireAdmin()
  return handleWarnExport({ params: request.nextUrl.searchParams, allowed: null, distinctId: admin.id, orgId: 'nextchapter-admin', fileBase: 'warn-notices' })
}
