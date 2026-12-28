'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/auth'
import { captureServerEvent } from '@/lib/posthog/server'
import { prisma } from '@/lib/prisma'
import { buildStoryPlaybook } from '@/lib/stories/playbook'
import { PLAYBOOK_MIN_STORIES, storiesCount } from '@/lib/stories/story-text'

export async function setStoryStatus(id: string, status: 'ready' | 'hidden') {
  const admin = await requireAdmin()
  await prisma.careerStory.update({ where: { id }, data: { status, ...(status === 'ready' ? { reviewReason: null } : {}) } })
  captureServerEvent(admin?.email ?? 'admin', status === 'ready' ? 'career_story_approved' : 'career_story_hidden', { storyId: id })
  revalidatePath('/support/admin/stories')
}

export async function rebuildPlaybook(_prev: { message?: string } | undefined): Promise<{ message?: string }> {
  const admin = await requireAdmin()
  try {
    const built = await buildStoryPlaybook('manual', admin?.email ?? 'admin')
    if (!built) return { message: `It takes at least ${PLAYBOOK_MIN_STORIES} approved stories to find a pattern. Send more to stories@, or approve the ones waiting.` }
    revalidatePath('/support/admin/stories')
    return { message: `Updated from ${storiesCount(built.storyCount)}.` }
  } catch (err) {
    console.error('Story playbook rebuild failed:', err)
    return { message: 'The summary could not be written, so the last one is still shown. Try again in a minute.' }
  }
}
