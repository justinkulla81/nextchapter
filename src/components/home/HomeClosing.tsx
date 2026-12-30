import { AssessmentCtaLabel } from '@/components/ab/AssessmentCtaLabel'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { ClosingBand } from '@/components/marketing/refresh/parts'
import { PILL } from '@/components/marketing/refresh/styles'
import { MARKET_REALITY_START_HREF } from '@/lib/onboarding/resume-rule'
import { START_LABEL } from '@/lib/onboarding/start-label'

/** The hero's action again, at the end of the page, for people who read to the bottom (owner, 2026-12-30). */
export function HomeClosing() {
  return (
    <ClosingBand
      title="See where you stand today"
      lead="Free for Members, always. Add your résumé, no questions first."
      action={
        <TrackedLink href={MARKET_REALITY_START_HREF} event="homepage_cta_clicked" properties={{ cta: 'closing_assessment', variant: 'back_to_work' }} className={PILL}>
          <AssessmentCtaLabel>{START_LABEL}</AssessmentCtaLabel>
        </TrackedLink>
      }
    />
  )
}
