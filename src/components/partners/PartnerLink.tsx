'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { posthog } from '@/lib/posthog/client'
import type { PartnerClickEvent } from '@/lib/regions/partner-benefits'

/**
 * A link to a region partner's board from a public page. A click fires the PostHog event and a same-origin beacon that keeps a
 * Postgres copy for the partner's own click counts (/api/track/partner-click). In a preview (the demo portal, dev pages) nothing is
 * counted. Never breaks the click.
 */
export function PartnerLink({ href, event, props, preview = false, className, children }: {
  href: string
  event: PartnerClickEvent
  props: { partnerOrgId: string; region: string; market: string; page: string }
  preview?: boolean
  className?: string
  children: ReactNode
}) {
  const onClick = () => {
    if (preview) return
    try {
      posthog.capture(event, props)
      const body = JSON.stringify({ event, ...props })
      if (!navigator.sendBeacon?.('/api/track/partner-click', new Blob([body], { type: 'application/json' }))) {
        void fetch('/api/track/partner-click', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {})
      }
    } catch {
      // analytics must never break a click
    }
  }
  return <Link href={href} prefetch={false} onClick={onClick} className={className}>{children}</Link>
}
