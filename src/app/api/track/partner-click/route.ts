import { NextResponse, type NextRequest } from 'next/server'
import { getClientIp } from '@/lib/http/client-ip'
import { isLoopbackIp, isTrustedOwnerIp } from '@/lib/http/trusted-ips'
import { mirrorServerEvent } from '@/lib/posthog/server'
import { entryComplete, isPartnerClickEvent } from '@/lib/regions/partner-benefits'
import { loadPartnerBenefits } from '@/lib/regions/partner-benefits-server'

// The partner links' beacon (PartnerLink): the click on a public page's partner box or comparison credit, kept in Postgres so the
// partner's portal can count clicks by market and month (Reports › Recruiting where the layoffs are). PostHog gets the same event from the browser,
// so this writes only the Postgres copy. Only a partner in the stored figure counts; the owner's own visits never do. Always 204.
export async function POST(request: NextRequest) {
  try {
    const site = request.headers.get('sec-fetch-site')
    if (site && site !== 'same-origin') return new NextResponse(null, { status: 204 })
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const event = b?.event
    const orgId = typeof b?.partnerOrgId === 'string' ? b.partnerOrgId : ''
    const market = typeof b?.market === 'string' && /^\d{5}$/.test(b.market) ? b.market : null
    const page = typeof b?.page === 'string' ? b.page.slice(0, 200) : null
    if (!isPartnerClickEvent(event) || !orgId || !market) return new NextResponse(null, { status: 204 })
    const ip = await getClientIp()
    if (isTrustedOwnerIp(ip) || isLoopbackIp(ip)) return new NextResponse(null, { status: 204 })
    const fig = await loadPartnerBenefits()
    const p = fig?.partners.find((x) => x.orgId === orgId)
    if (!p || !p.markets.includes(market)) return new NextResponse(null, { status: 204 })
    // A comparison page credits only a Complete partner; the layoff-page box is any partner in the figure (Essentials too).
    if (event === 'comparison_partner_link_clicked' && !entryComplete(p)) return new NextResponse(null, { status: 204 })
    mirrorServerEvent('anon', event, { partnerOrgId: orgId, region: p.regionSlug, market, page })
  } catch {
    // counting must never break anything
  }
  return new NextResponse(null, { status: 204 })
}
