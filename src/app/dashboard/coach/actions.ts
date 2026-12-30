'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { getOrCreateCandidateProfile } from '@/lib/profile'
import { getOrCreateCoachConversation } from '@/lib/coach/get-conversation'
import { generateCoachReply } from '@/lib/coach/generate-reply'
import { COACH_MESSAGE_MAX_LENGTH } from '@/lib/constants/coach'
import { captureServerEvent } from '@/lib/posthog/server'

export type FormState = { error?: string } | undefined
export type VicReply = { reply: string; error?: undefined } | { error: string; reply?: undefined }

/** Saves the member's message, gets Vic's reply and saves that. One conversation per member, whichever page they write from. */
async function answer(content: string, surface: 'home' | 'coaching'): Promise<VicReply> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.is_anonymous) return { error: 'You need to be logged in to do this.' }

  const text = content.trim()
  if (!text) return { error: 'Type a message first.' }
  if (text.length > COACH_MESSAGE_MAX_LENGTH) return { error: `That message is too long. Keep it under ${COACH_MESSAGE_MAX_LENGTH.toLocaleString('en-US')} characters.` }

  const profile = await getOrCreateCandidateProfile(user.id)
  const conversation = await getOrCreateCoachConversation(profile.id, profile.firstName)
  await prisma.coachMessage.create({ data: { conversationId: conversation.id, role: 'user', content: text } })
  const reply = await generateCoachReply(conversation.id, profile.id, text)
  await prisma.coachMessage.create({ data: { conversationId: conversation.id, role: 'assistant', content: reply } })
  captureServerEvent(profile.id, 'coach_message_sent', { hasReply: !!reply, surface })
  return { reply }
}

/** The full chat on /coaching. */
export async function sendCoachMessage(_prevState: FormState, formData: FormData): Promise<FormState> {
  const result = await answer((formData.get('content') as string | null) ?? '', 'coaching')
  if (result.error) return { error: result.error }
  revalidatePath('/coaching')
}

/** "Ask Vic" on Home. Returns the reply and refreshes nothing: Home is a heavy page and the box holds the exchange itself. */
export async function askVic(content: string): Promise<VicReply> {
  try {
    return await answer(typeof content === 'string' ? content : '', 'home')
  } catch (error) {
    console.error('[ask-vic]', error)
    return { error: 'Vic could not answer just now. Your message is still here, so try again in a minute.' }
  }
}
