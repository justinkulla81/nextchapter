'use server'

// Get noticed, the job seeker's choices (src/lib/get-noticed/): let one employer know about an application made in its own system
// and share the Dossier with that one company, say no thanks, or stop sharing.

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { captureServerEvent } from '@/lib/posthog/server'
import { declineOffer, flagApplication, withdrawFlag } from '@/lib/get-noticed/server'

export type NoticedResult = { ok: true; message: string } | { ok: false; error: string }

const SIGNED_OUT: NoticedResult = { ok: false, error: 'Your session ended. Sign in again, then try once more.' }

async function profileId(): Promise<string | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  return (await getOrCreateCandidateProfile(user.id)).id
}

/** "Let <company> know, and share my Dossier with them": consent for that one company. */
export async function shareWithEmployerAction(trackedJobId: string, placement: 'home' | 'apply_check'): Promise<NoticedResult> {
  const id = await profileId()
  if (!id) return SIGNED_OUT
  if (typeof trackedJobId !== 'string' || !trackedJobId) return { ok: false, error: 'We could not find that job. Refresh the page and try again.' }
  const r = await flagApplication(id, trackedJobId)
  if (!r.ok) return r
  captureServerEvent(id, 'flag_offer_accepted', { trackedJobId, placement })
  revalidatePath('/dashboard')
  return { ok: true, message: `Done. Your profile is shared with ${r.companyName}, with a note that you applied. We’ll tell you if they open it.` }
}

export async function declineFlagOfferAction(trackedJobId: string, placement: 'home' | 'apply_check'): Promise<NoticedResult> {
  const id = await profileId()
  if (!id) return SIGNED_OUT
  const ok = await declineOffer(id, trackedJobId)
  if (!ok) return { ok: false, error: 'That didn’t save. Try again in a minute.' }
  captureServerEvent(id, 'flag_offer_declined', { trackedJobId, placement })
  revalidatePath('/dashboard')
  return { ok: true, message: 'Okay. We won’t ask about this one again.' }
}

/** Stop sharing the Dossier with that company: its link stops working and nothing more is sent to it. */
export async function stopSharingAction(flagId: string): Promise<NoticedResult> {
  const id = await profileId()
  if (!id) return SIGNED_OUT
  const r = await withdrawFlag(id, flagId)
  if (!r) return { ok: false, error: 'We could not find that. Refresh the page and try again.' }
  captureServerEvent(id, 'flag_withdrawn', { flagId })
  revalidatePath('/dashboard')
  return { ok: true, message: `Stopped. ${r.companyName} can no longer open your profile from our link.` }
}
