'use client'

import { useEffect } from 'react'
import { posthog } from '@/lib/posthog/client'

/** A member company's profile was shown on its employer page (the page is cached, so the view is counted in the browser). */
export function MemberProfileViewed({ memberCompanyId, orgName, openRoles, considersRelocation }: { memberCompanyId: string; orgName: string; openRoles: number; considersRelocation: boolean }) {
  useEffect(() => {
    posthog.capture('employer_profile_viewed', { memberCompanyId, orgName, openRoles, considersRelocation, path: window.location.pathname })
  }, [memberCompanyId, orgName, openRoles, considersRelocation])
  return null
}
