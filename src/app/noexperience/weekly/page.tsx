import type { Metadata } from 'next'
import Link from 'next/link'
import { NOINDEX } from '@/lib/seo/canonical'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import { CrucibleWeeklyFlow } from '@/components/crucible/CrucibleWeeklyFlow'
import { getCrucibleWeeklyState } from '@/app/noexperience/actions'

export const metadata: Metadata = { ...NOINDEX, title: { absolute: 'This week on noexperienceneeded.ai' } }
export const dynamic = 'force-dynamic'

export default async function CrucibleWeeklyPage() {
  const state = await getCrucibleWeeklyState()
  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>
      {state.hasSession ? (
        <CrucibleWeeklyFlow state={state} />
      ) : (
        <div className="mx-auto max-w-xl space-y-4 px-6 py-16 text-center">
          <h1 className="text-2xl font-semibold text-foreground">The weekly challenge is for people who&apos;ve taken the test.</h1>
          <p className="text-muted-foreground">
            Take the challenge first (about 20 minutes). Then a new AI mistake to catch shows up here every Monday, and each
            one adds to your record.
          </p>
          <Link href="/noexperience/test" className="inline-flex rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white">
            Take the challenge
          </Link>
        </div>
      )}
    </div>
  )
}
