import type { Metadata } from 'next'
import { NOINDEX } from '@/lib/seo/canonical'
import Link from 'next/link'
import { CrucibleTestFlow } from '@/components/crucible/CrucibleTestFlow'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import type { CrucibleSource } from '@prisma/client'
import { getCrucibleResumeState } from '@/app/noexperience/actions'
import { findOpenCohort } from '@/lib/crucible/partners/cohort-data'
import { isCrucibleIndustry } from '@/lib/crucible/scenarios/industries'

export const metadata: Metadata = { ...NOINDEX, title: { absolute: 'noexperienceneeded.ai Challenge' } }

function resolveSource(src: string | undefined): CrucibleSource {
  if (src === 'nc_newgrad') return 'NC_NEWGRAD'
  if (src === 'nc_assessment') return 'NC_ASSESSMENT'
  return 'LANDING'
}

export default async function CrucibleTestPage({
  searchParams,
}: {
  searchParams: Promise<{ src?: string; cohort?: string; industry?: string }>
}) {
  const { src, cohort: cohortCode, industry } = await searchParams
  const source = resolveSource(src)
  // An attempt already in progress in this browser (the session cookie)
  // picks up where it stopped instead of starting over.
  const resume = await getCrucibleResumeState().catch(() => null)
  // A partner's invite link: the group must exist and be open. Participants are told their results go to the organization.
  const cohort = cohortCode ? await findOpenCohort(cohortCode).catch(() => null) : null

  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>
      {cohort && (
        <p className="mx-auto mt-4 w-full max-w-3xl px-6 text-sm text-muted-foreground">
          Invited by {cohort.orgName}. Your name, email, scores and progress are shared with {cohort.orgName}.
        </p>
      )}
      <CrucibleTestFlow
        source={source}
        skipEmail={source !== 'LANDING'}
        skipResume={source !== 'LANDING'}
        resume={resume}
        cohortCode={cohort ? cohortCode?.trim().toUpperCase() ?? null : null}
        initialIndustry={isCrucibleIndustry(industry) ? industry : null}
      />
    </div>
  )
}
