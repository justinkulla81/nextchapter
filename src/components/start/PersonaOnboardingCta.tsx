'use client'

import Link from 'next/link'
import { usePostHog } from '@/lib/posthog/client'
import { Button } from '@/components/ui/button'
import { SITUATION_SESSION_KEY, type SituationKey } from '@/lib/constants/onboarding'
import { QUESTIONS_START_HREF } from '@/lib/onboarding/resume-rule'
import { AssessmentCtaLabel } from '@/components/ab/AssessmentCtaLabel'

export function PersonaOnboardingCta({
  persona,
  situation,
  source,
  label = 'Get your hireability score',
  placement,
  pill = false,
}: {
  persona: string
  situation: SituationKey
  /** The page it sits on, when that page already knows who the visitor is ('network:company:<slug>'). */
  source?: string
  label?: string
  /** Which of the page's two buttons was clicked. */
  placement?: 'hero' | 'closing'
  /** The rounded button of the 2027 pages. */
  pill?: boolean
}) {
  const posthog = usePostHog()

  return (
    <Button
      size="lg"
      variant="cta"
      className={pill ? 'h-auto min-h-14 rounded-full px-8 py-3 text-base' : undefined}
      nativeButton={false}
      render={
        <Link
          // The situation rides on the link too: onboarding runs on the candidate host, where this page's session storage is not seen.
          href={`${QUESTIONS_START_HREF}&situation=${situation}`}
          onClick={() => {
            posthog?.capture('persona_landing_cta_clicked', { persona, situation, source, placement })
            sessionStorage.setItem(SITUATION_SESSION_KEY, situation)
          }}
        />
      }
    >
      <AssessmentCtaLabel>{label}</AssessmentCtaLabel>
    </Button>
  )
}
