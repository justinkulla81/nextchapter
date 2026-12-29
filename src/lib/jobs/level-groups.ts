// The level a target title names, for counting open roles (src/lib/market/own-counts-core.ts). Deliberately coarser than
// infer-job-function.ts's LEVEL_KEYWORDS: "SVP of X" and "Head of X" are the same market for someone targeting "VP of X".
// A bare "Partner" is senior leadership; a staff title ("HR Business Partner") is not (isAmbiguousPartnerTitle).

import { isAmbiguousPartnerTitle } from './infer-job-function'

export type MarketLevelGroup = 'SENIOR_LEADERSHIP' | 'DIRECTOR' | 'MANAGER'

const SENIOR_LEADERSHIP_PATTERN = /\b(vp|svp|evp|vice\s+president|head\s+of|chief|president|ceo|coo|cfo|cto|cmo|cpo|chro|cro)\b/i
const DIRECTOR_PATTERN = /\bdirector\b/i // "senior director" already contains "director"
const MANAGER_PATTERN = /\b(manager|team\s+lead(er)?|group\s+lead(er)?)\b/i

export function classifyTitleLevelGroup(title: string): MarketLevelGroup | null {
  if (SENIOR_LEADERSHIP_PATTERN.test(title) || isAmbiguousPartnerTitle(title)) return 'SENIOR_LEADERSHIP'
  if (DIRECTOR_PATTERN.test(title)) return 'DIRECTOR'
  if (MANAGER_PATTERN.test(title)) return 'MANAGER'
  return null
}
