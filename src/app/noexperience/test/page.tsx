import type { Metadata } from 'next'
import { NOINDEX } from '@/lib/seo/canonical'
import Link from 'next/link'
import { CrucibleTestFlow } from '@/components/crucible/CrucibleTestFlow'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import type { CrucibleSource } from '@prisma/client'
import { getCrucibleResumeState } from '@/app/noexperience/actions'

export const metadata: Metadata = { ...NOINDEX, title: { absolute: 'noexperienceneeded.ai Challenge' } }

function resolveSource(src: string | undefined): CrucibleSource {
  if (src === 'nc_newgrad') return 'NC_NEWGRAD'
  if (src === 'nc_assessment') return 'NC_ASSESSMENT'
  return 'LANDING'
}

export default async function CrucibleTestPage({
  searchParams,
}: {
  searchParams: Promise<{ src?: string }>
}) {
  const { src } = await searchParams
  const source = resolveSource(src)
  // An attempt already in progress in this browser (the session cookie)
  // picks up where it stopped instead of starting over.
  const resume = await getCrucibleResumeState().catch(() => null)

  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>
      <CrucibleTestFlow source={source} skipEmail={source !== 'LANDING'} skipResume={source !== 'LANDING'} resume={resume} />
    </div>
  )
}
