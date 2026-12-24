'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'

// A link on a portal Home that records which Home item was acted on, so we can see which items people use. The href is not
// sent: some portal links carry an access token. `also`: a second event a Home of its own fires as well (the grant Home's
// grant_home_action_clicked, with the item as its action).
export type HomeLinkEvent = { event: string; props: Record<string, string> }
export function PortalHomeLink({ href, portal, item, className, children, also }: { href: string; portal: string; item: string; className?: string; children: ReactNode; also?: HomeLinkEvent }) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => {
        posthog.capture('portal_home_action_clicked', { portal, item })
        if (also) posthog.capture(also.event, { ...also.props, action: item })
      }}
    >
      {children}
    </Link>
  )
}
