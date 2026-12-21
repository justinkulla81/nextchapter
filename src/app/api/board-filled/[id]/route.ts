import { NextResponse, type NextRequest } from 'next/server'
import { verifyLink } from '@/lib/email/signed-links'
import { captureServerEvent } from '@/lib/posthog/server'
import { isMailScanner } from '@/lib/leads/lifecycle/prefill'
import { isFilledAnswer } from '@/lib/regions/board-owner'
import { recordFilledAnswer } from '@/lib/regions/board-owner-server'

// The one-click answers in the "Filled?" email (src/emails/board-filled-ask.tsx) and on its follow-up page. The signature is the
// credential (signLink 'board-filled', posting, question, answer). A mail scanner's prefetch is not an answer: it lands on the page,
// which asks again.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const sp = request.nextUrl.searchParams
  const q = sp.get('q') === 'via' ? 'via' : 'filled'
  const a = sp.get('a')
  const page = new URL(`/jobs/filled?p=${encodeURIComponent(id)}`, request.url)
  if (!isFilledAnswer(a) || !verifyLink(sp.get('sig'), 'board-filled', id, q, a)) {
    page.searchParams.set('bad', '1')
    return NextResponse.redirect(page)
  }
  if (isMailScanner(request.headers.get('user-agent'))) return NextResponse.redirect(page)
  try {
    const saved = await recordFilledAnswer(id, q, a)
    if (!saved) {
      page.searchParams.set('bad', '1')
      return NextResponse.redirect(page)
    }
    captureServerEvent(`board-job:${id}`, 'board_filled_answered', { postingId: id, institutionId: saved.institutionId, question: q, answer: a })
    page.searchParams.set('q', q)
    page.searchParams.set('a', a)
  } catch (e) {
    console.error('board filled answer failed:', e instanceof Error ? e.message : e)
    page.searchParams.set('err', '1')
  }
  return NextResponse.redirect(page)
}
