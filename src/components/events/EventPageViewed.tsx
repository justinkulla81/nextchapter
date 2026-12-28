'use client'

import { useEffect } from 'react'
import { posthog } from '@/lib/posthog/client'

/** Fires event_page_viewed once when an organization's event page opens (the visit itself is counted by /i/<slug>/c/<link>). */
export function EventPageViewed({ institutionId, campaignLink, family }: { institutionId: string; campaignLink: string; family: string | null }) {
  useEffect(() => {
    posthog.capture('event_page_viewed', { institutionId, campaignLink, family })
  }, [institutionId, campaignLink, family])
  return null
}
