import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicSiteHeader, PublicSiteFooter } from '@/components/marketing/PublicSiteChrome'
import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { ApplyForm, Confirmation, SendPendingApplication } from '@/components/careers/ApplyForm'
import { APPLY_ROLES, PENDING_APPLICATION_COOKIE } from '@/lib/careers/application'

// The roles are indexed; the form behind them is not.
export const metadata: Metadata = {
  title: 'Apply: careers at NextChapter',
  robots: { index: false, follow: false },
}

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ role?: string; sent?: string }> }) {
  const { role, sent } = await searchParams
  const {
    data: { user },
  } = await (await createClient()).auth.getUser()
  const signedIn =
    !!user && user.is_anonymous !== true && !!(await prisma.candidateProfile.findUnique({ where: { userId: user.id }, select: { registrationCompletedAt: true } }))?.registrationCompletedAt
  const [pendingId, token] = ((await cookies()).get(PENDING_APPLICATION_COOKIE)?.value ?? '').split('.')
  const pending =
    signedIn && pendingId && token
      ? await prisma.careerApplication.findFirst({ where: { id: pendingId, claimToken: token, awaitingAccountSince: { not: null } }, select: { roleTitle: true } })
      : null

  return (
    <div className="flex flex-1 flex-col bg-white">
      <PublicSiteHeader current="careers" />
      <main className="mx-auto w-full max-w-xl px-6 py-10">
        <Link href="/careers" className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-navy">
          All roles
        </Link>
        <h1 className="mt-4 text-balance text-3xl font-bold tracking-tight text-navy">Apply with your resume</h1>
        <p className="mt-2 text-muted-foreground">
          {signedIn ? 'Choose the role and upload the resume you want our hiring team to read.' : 'Choose the role and upload your resume. It also sets up the free NextChapter account you apply from.'}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">Our hiring team gets your name, email address, resume and the role.</p>
        <div className="mt-8">
          {sent ? (
            <Confirmation />
          ) : pending ? (
            <SendPendingApplication roleTitle={pending.roleTitle} />
          ) : (
            <ApplyForm roles={APPLY_ROLES.map((r) => ({ slug: r.slug, title: r.title }))} initialRole={role} signedIn={signedIn} />
          )}
        </div>
      </main>
      <PublicSiteFooter page="careers" />
    </div>
  )
}
