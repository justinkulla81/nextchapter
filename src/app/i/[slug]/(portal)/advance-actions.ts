'use server'

import { connectEllucianCrm, disconnectEllucianCrm, syncEllucianCrmNow, type RecruitFormState } from '@/lib/higher-ed/recruit/actions-core'

// Admin > Roster > Ellucian CRM Advance (src/lib/higher-ed/recruit/actions-core.ts does the work).

export async function connectAdvance(slug: string, prev: RecruitFormState, formData: FormData): Promise<RecruitFormState> {
  return connectEllucianCrm('ADVANCE', slug, prev, formData)
}

export async function syncAdvanceNow(slug: string): Promise<{ error?: string; message?: string }> {
  return syncEllucianCrmNow('ADVANCE', slug)
}

export async function disconnectAdvance(slug: string): Promise<{ error?: string }> {
  return disconnectEllucianCrm('ADVANCE', slug)
}
