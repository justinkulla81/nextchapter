'use client'

import { buttonVariants } from '@/components/ui/button'
import { ResumeMatchBox } from '@/components/capture/ResumeMatchBox'
import { useRegionArrival } from '@/components/regions/region-arrival'
import { regionBySlug } from '@/lib/regions/regions'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

/** The résumé box on a job page. Not shown to someone from a region board, whose one sign-up is the board's own (ApplyAndSave). */
export function JobResumeBox({ jobId, company, applyUrl, similarHref }: { jobId: string; company: string; applyUrl: string; similarHref?: string }) {
  const arrival = useRegionArrival()
  if (regionBySlug(arrival?.region)) return null
  return (
    <ResumeMatchBox
      placement="job_top"
      jobId={jobId}
      company={company}
      similarHref={similarHref}
      afterSaved={
        <a
          href={applyUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={() => posthog.capture('public_job_apply_clicked', { jobId, company, placement: 'resume_box', variant: 'returning' })}
          className={cn(buttonVariants({ size: 'lg' }), 'mt-3 h-11 rounded-full bg-action px-5 text-action-foreground hover:brightness-95')}
        >
          Go to the employer’s site to apply
        </a>
      }
    />
  )
}
