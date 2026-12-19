import { NextResponse, type NextRequest } from 'next/server'
import { captureServerEvent } from '@/lib/posthog/server'
import { readLeadClickUrl } from '@/lib/email/lead-click-link'
import { isMailScanner } from '@/lib/leads/lifecycle/prefill'

// A tracked link in an email to someone without an account (alert digests, the weekly newsletter, the journey plan).
// Records `email_link_clicked` against the address (the distinct id the sent events use) and redirects to the signed
// destination, which already carries its UTM tags. No database read. A mail scanner's prefetch is redirected but not
// counted. A bad signature goes to the homepage, so this is not an open redirect; a tracking failure never blocks it.
export async function GET(request: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin
  const parsed = readLeadClickUrl(request.nextUrl.searchParams)
  if (!parsed) return NextResponse.redirect(new URL('/', appUrl))
  if (request.method === 'GET' && !isMailScanner(request.headers.get('user-agent'))) {
    try {
      captureServerEvent(parsed.email, 'email_link_clicked', {
        email_kind: parsed.emailKind,
        link_kind: parsed.linkKind,
        jobId: parsed.jobId ?? null,
        leadKind: parsed.leadKind ?? null,
        destination: parsed.url.slice(0, 300),
      })
    } catch (error) {
      console.error('Failed to record lead email click:', error)
    }
  }
  return NextResponse.redirect(parsed.url)
}
