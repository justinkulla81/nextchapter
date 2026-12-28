import type { Metadata } from 'next'
import Link from 'next/link'
import { NOINDEX } from '@/lib/seo/canonical'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import { EmployedForm } from './EmployedForm'

export const metadata: Metadata = { ...NOINDEX, title: { absolute: 'Got a job? | noexperienceneeded.ai' } }

// From the weekly email's "Got a job? Tell us" link. The page only asks; the button records it.
export default async function NenJobPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams
  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl space-y-4 px-6 py-12">
        <h1 className="text-2xl font-bold">Did you get a job?</h1>
        {t ? (
          <>
            <p className="text-muted-foreground">
              Tell us with one click. If an organization invited you to the challenge, they see it too: it helps them show the program works.
            </p>
            <EmployedForm token={t} />
          </>
        ) : (
          <p className="text-muted-foreground">This link is missing its code. Open the latest weekly email and use its link.</p>
        )}
      </main>
    </div>
  )
}
