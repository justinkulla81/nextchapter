'use server'

import { markSeen } from '@/lib/get-noticed/server'

// The employer opened a flagged Dossier: called from the page in the browser, so a mail scanner that fetches the signed link
// does not count as a view. Marks Seen once; the job seeker hears in their next weekly email and on Home.
export async function markFlaggedSeenAction(slug: string, id: string, sig: string): Promise<boolean> {
  if (typeof sig !== 'string' || sig.length > 64) return false
  return markSeen(slug, id, sig)
}
