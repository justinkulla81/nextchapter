import { NextResponse, type NextRequest } from 'next/server'
import { regionBySlug } from '@/lib/regions/regions'
import { REF_COOKIE, REF_COOKIE_DAYS, isRefTag, refCookieValue, refFromCookie, shareTarget } from '@/lib/regions/referral-share'

// A "Know someone who'd move back?" link (src/lib/regions/referral-share.ts): keeps the sharer's referral tag for 30 days so the
// friend's sign-up on the board credits them, then sends the friend to the job or the board. The first link a browser opened keeps
// the credit. Stores nothing in the database and nothing about the friend. Crawlers and link previews get the redirect only.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|monitor|curl|wget|python|headless|linkedin/i

export async function GET(request: NextRequest, { params }: { params: Promise<{ region: string }> }) {
  const { region: slug } = await params
  const region = regionBySlug(slug)
  if (!region) return NextResponse.redirect(new URL('/jobs', request.url))
  const sp = request.nextUrl.searchParams
  const res = NextResponse.redirect(new URL(shareTarget(region.slug, sp.get('job')), request.url))
  res.headers.set('Cache-Control', 'no-store')
  const tag = sp.get('ref')
  const ua = request.headers.get('user-agent') ?? ''
  const kept = refFromCookie(request.cookies.get(REF_COOKIE)?.value, region.slug)
  if (isRefTag(tag) && !kept && !BOT.test(ua) && !request.headers.get('next-router-prefetch')) {
    res.cookies.set(REF_COOKIE, refCookieValue(region.slug, tag), { maxAge: REF_COOKIE_DAYS * 86_400, httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  }
  return res
}
