'use client'

import { useEffect } from 'react'
import { posthog } from '@/lib/posthog/client'

/** Fires industry_landing_viewed once when an industry kit's landing page opens (/hiring/<org>/<industry>-in-<city>-<st>). */
export function IndustryLandingViewed({ institutionId, orgSlug, industry, city, state }: { institutionId: string; orgSlug: string; industry: string; city: string; state: string }) {
  useEffect(() => {
    posthog.capture('industry_landing_viewed', { institutionId, orgSlug, industry, city, state })
  }, [institutionId, orgSlug, industry, city, state])
  return null
}
