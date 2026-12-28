'use client'

import { useEffect } from 'react'
import { posthog } from '@/lib/posthog/client'

/** The organization opened its member value report in the portal (Talent Hub › Member value report). */
export function MemberValueReportViewed({ orgId, quarter, members, sample }: { orgId: string; quarter: string; members: number; sample: boolean }) {
  useEffect(() => {
    posthog.capture('member_value_report_viewed', { orgId, quarter, members, sample })
  }, [orgId, quarter, members, sample])
  return null
}
