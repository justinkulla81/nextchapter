'use server'

import { applyJourneyChange } from '@/lib/journey/apply'
import { graceDaysFrom, reportNewJob } from '@/lib/higher-ed/transition'
import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { captureServerEvent } from '@/lib/posthog/server'
import { isDossierUnlocked } from '@/lib/scoring/dossier-unlock'
import { BROWSER_MAX_UPLOAD_BYTES } from '@/lib/uploads/browser-limit'

export type FormState = { error?: string; submitted?: boolean } | undefined

const MAX_FILE_SIZE = BROWSER_MAX_UPLOAD_BYTES

export async function submitBountyClaim(_prevState: FormState, formData: FormData): Promise<FormState> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'You need to be logged in to do this.' }

  const profile = await getOrCreateCandidateProfile(user.id)

  const dossierStatus = await isDossierUnlocked(profile.id)
  if (!dossierStatus.unlocked) {
    return {
      error: `The Offer Bonus requires an unlocked Dossier to submit. ${dossierStatus.reason} Come back once you're there.`,
    }
  }

  const companyName = (formData.get('companyName') as string | null)?.trim()
  const roleTitle = (formData.get('roleTitle') as string | null)?.trim()
  const startDateRaw = formData.get('startDate') as string | null
  const testimonial = (formData.get('testimonial') as string | null)?.trim()
  const file = formData.get('offerLetter') as File | null

  if (!companyName || !roleTitle || !startDateRaw) {
    return { error: 'Fill in the company, role, and start date.' }
  }
  if (!testimonial || testimonial.length < 20) {
    return { error: 'Tell us a bit about your experience — this is part of what gets reviewed.' }
  }
  const startDate = new Date(startDateRaw)
  if (Number.isNaN(startDate.getTime())) {
    return { error: 'Enter a valid start date.' }
  }
  if (!file || file.size === 0) {
    return { error: 'Upload your offer letter or written confirmation of employment.' }
  }
  if (file.size > MAX_FILE_SIZE) {
    return { error: 'File is too large — please upload something under 4 MB.' }
  }
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!ext || !['pdf', 'png', 'jpg', 'jpeg'].includes(ext)) {
    return { error: 'Please upload a PDF or image (PNG/JPG) of your offer letter.' }
  }

  const admin = createAdminClient()
  const path = `${profile.id}/${crypto.randomUUID()}.${ext}`
  const { error: uploadError } = await admin.storage
    .from('offer-letters')
    .upload(path, file, { contentType: file.type || undefined })

  if (uploadError) {
    return { error: 'Something went wrong uploading your file. Please try again.' }
  }

  await prisma.bountyClaim.create({
    data: {
      candidateId: profile.id,
      companyName,
      roleTitle,
      startDate,
      offerLetterUrl: path,
      gradeAtSubmission: 'Dossier unlocked',
      testimonial,
    },
  })

  captureServerEvent(profile.id, 'hired_submitted')

  // Landed (src/lib/journey/apply.ts). For college alumni, the new job is also
  // recorded with each college they've joined (employment, outcome, grace).
  const memberships = await prisma.institutionMember.findMany({
    where: { candidateId: profile.id, status: { in: ['CLAIMED', 'ACTIVE'] } },
    select: { id: true, institution: { select: { enabledFeatures: true } } },
  })
  for (const m of memberships) {
    await reportNewJob({
      memberId: m.id,
      candidateId: profile.id,
      companyName,
      title: roleTitle,
      startDate,
      helpedByInstitution: null,
      shareMilestone: false,
      graceDays: graceDaysFrom(m.institution.enabledFeatures),
    })
  }
  await applyJourneyChange(profile.id, { stage: 'LANDED', source: 'GOT_HIRED', note: `${roleTitle} at ${companyName}` })

  revalidatePath('/dashboard/got-hired')
  return { submitted: true }
}
