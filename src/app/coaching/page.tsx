import type { Metadata } from 'next'
import { CoachingMemberView, CoachingVisitorView, type KnownContact } from '@/components/coaching/CoachingPageView'
import { StructuredData } from '@/components/StructuredData'
import { getOrCreateCoachConversation } from '@/lib/coach/get-conversation'
import { prisma } from '@/lib/prisma'
import { pageH1, pageMetadata } from '@/lib/seo/keywords'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = pageMetadata('/coaching')

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'NextChapter career coaching',
  serviceType: 'Career coaching',
  provider: { '@type': 'Organization', name: 'NextChapter', url: 'https://launchyournextchapter.com' },
  areaServed: 'US',
  audience: { '@type': 'Audience', audienceType: 'Job seekers' },
  description: 'Victoria, a free AI career coach for job seekers, with a waitlist for a human career coach.',
  url: 'https://launchyournextchapter.com/coaching',
}

export default async function CoachingPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  let knownContact: KnownContact | undefined
  if (user?.email) {
    const profile = await prisma.candidateProfile.findUnique({
      where: { userId: user.id },
      select: { id: true, firstName: true, lastName: true, registrationCompletedAt: true, coachId: true },
    })
    knownContact = { email: user.email, firstName: profile?.firstName ?? null, lastName: profile?.lastName ?? null }

    // Only a fully registered member has a profile Vic can ground an answer in. Anyone still signing up gets the visitor page.
    if (!user.is_anonymous && profile?.registrationCompletedAt) {
      const conversation = await getOrCreateCoachConversation(profile.id, profile.firstName)
      return <CoachingMemberView messages={conversation.messages} hasCoach={!!profile.coachId} />
    }
  }

  return (
    <>
      <StructuredData data={jsonLd} />
      <CoachingVisitorView title={pageH1('/coaching', 'A free AI career coach for your job search')} knownContact={knownContact} />
    </>
  )
}
