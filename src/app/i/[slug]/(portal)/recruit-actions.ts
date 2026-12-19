'use server'

import { connectEllucianCrm, disconnectEllucianCrm, syncEllucianCrmNow, type RecruitFormState } from '@/lib/higher-ed/recruit/actions-core'

// Admin > Roster > Ellucian CRM Recruit (src/lib/higher-ed/recruit/actions-core.ts does the work).

export async function connectRecruit(slug: string, prev: RecruitFormState, formData: FormData): Promise<RecruitFormState> {
  return connectEllucianCrm('RECRUIT', slug, prev, formData)
}

export async function syncRecruitNow(slug: string): Promise<{ error?: string; message?: string }> {
  return syncEllucianCrmNow('RECRUIT', slug)
}

export async function disconnectRecruit(slug: string): Promise<{ error?: string }> {
  return disconnectEllucianCrm('RECRUIT', slug)
}
