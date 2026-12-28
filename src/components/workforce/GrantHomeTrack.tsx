'use client'

// The grant Home's two client pieces (screens-grant-home.tsx): the view event, once per load, and the links that are not
// PortalHomeLink (the report link and the draft PDF), each firing grant_home_action_clicked with its action.

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { posthog } from '@/lib/posthog/client'

export function GrantHomeViewed({ institutionId, sample, needs }: { institutionId: string; sample: boolean; needs: number }) {
  useEffect(() => {
    posthog.capture('grant_home_viewed', { institutionId, sample, needs })
  }, [institutionId, sample, needs])
  return null
}

export function GrantHomeLink({ href, institutionId, action, download = false, className, children }: { href: string; institutionId: string; action: string; download?: boolean; className?: string; children: ReactNode }) {
  const track = () => posthog.capture('grant_home_action_clicked', { institutionId, action })
  // A file download is a plain link: the router must not try to render it as a page.
  if (download) return <a href={href} download onClick={track} className={className}>{children}</a>
  return <Link href={href} onClick={track} className={className}>{children}</Link>
}
