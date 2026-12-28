import { NextResponse, type NextRequest } from 'next/server'
import { isBearerAuthorized } from '@/lib/auth/bearer-secret'
import { requireAdmin } from '@/lib/admin/auth'
import { exportSearchTerms, searchTermsCsv } from '@/lib/google/search-console'
import { captureServerEvent } from '@/lib/posthog/server'

// Several 25,000-row pages from Google; more than a page render's budget.
export const maxDuration = 120

// An admin's click, or Claude's cloud session with Bearer NC_OPS_TOKEN (OpsSecret, like ops-fetch), so the owner never has to download it.
export async function GET(req: NextRequest) {
  const ops = isBearerAuthorized(req.headers.get('authorization'), process.env.NC_OPS_TOKEN)
  const admin = ops ? null : await requireAdmin()
  const result = await exportSearchTerms()
  if ('error' in result) return NextResponse.json({ ok: false, message: result.error }, { status: 502 })
  captureServerEvent(admin?.email ?? 'ops', 'search_console_terms_exported', { rows: result.rows.length, startDate: result.startDate, endDate: result.endDate })
  return new NextResponse(searchTermsCsv(result.rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="search-console-terms-${result.endDate}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
