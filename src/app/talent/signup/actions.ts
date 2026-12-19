'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getOrCreateEmployerProfile } from '@/lib/profile'
import { prisma } from '@/lib/prisma'
import { captureServerEvent } from '@/lib/posthog/server'
import { claimHiringWorkspace } from '@/lib/organizations/service'
import { fileB2bSignupLeadLater } from '@/lib/crm/b2b-signup-lead'

export type CompleteEmployerSignupState = { error?: string } | undefined

async function finishEmployerSignup(userId: string, email: string | null | undefined, contactName: string, companyName: string) {
  const profile = await getOrCreateEmployerProfile(userId, companyName)

  await prisma.employerProfile.update({
    where: { id: profile.id },
    data: {
      contactName,
      companyName,
      noGhostingCommitmentAccepted: true,
      noGhostingCommitmentAcceptedAt: new Date(),
    },
  })

  // Joins the organization that invited this email, if any.
  const joined = await claimHiringWorkspace(profile.id, email).catch(() => false)
  captureServerEvent(profile.id, 'talent_signup_completed', { employerId: profile.id, joinedOrganization: joined })

  // Into the CRM and the owner's inbox (after the response; never fails the signup). Sample accounts are not leads.
  if (email && !profile.isSampleData) {
    fileB2bSignupLeadLater({
      source: 'talent_signup', ref: profile.id, email, fullName: contactName, orgName: companyName, orgType: 'EMPLOYER',
      roles: ['HIRING_MANAGER'], channel: 'Employer signup',
      summary: `Signed up as an employer (${companyName})`,
      note: [
        'Created an employer account at https://launchyournextchapter.com/talent/signup.',
        `Company: ${companyName}`,
        joined && 'Joined the organization that invited them.',
      ].filter(Boolean).join('\n'),
    })
  }
}

export async function completeEmployerSignup(
  _prevState: CompleteEmployerSignupState,
  formData: FormData
): Promise<CompleteEmployerSignupState> {
  const contactName = (formData.get('contactName') as string | null)?.trim()
  const companyName = (formData.get('companyName') as string | null)?.trim()
  const noGhostingAccepted = formData.get('noGhostingAccepted') === 'on'

  if (!contactName || !companyName) {
    return { error: 'Please fill in your name and company name.' }
  }
  if (!noGhostingAccepted) {
    return { error: 'Please acknowledge the No-Ghosting Commitment to continue.' }
  }

  const supabase = await createClient('talent')
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { error: 'Something went wrong starting your session. Please try again.' }
  }

  await finishEmployerSignup(user.id, user.email, contactName, companyName)

  redirect('/talent/roles/new')
}

// Called from CallbackHandler once a fresh (non-anonymous) employer signUp's
// confirmation email is clicked and a session is established — the signup
// form itself never got a session to call completeEmployerSignup with, so
// the contact/company name it collected rides along in user_metadata instead.
export async function completeEmployerSignupFromSession(): Promise<{ error?: string }> {
  const supabase = await createClient('talent')
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return { error: 'Something went wrong starting your session. Please try again.' }

  const contactName = (user.user_metadata?.full_name as string | undefined)?.trim()
  const companyName = (user.user_metadata?.company_name as string | undefined)?.trim()

  if (!contactName || !companyName) {
    return { error: 'Missing signup details — please try creating your account again.' }
  }

  await finishEmployerSignup(user.id, user.email, contactName, companyName)
  return {}
}
