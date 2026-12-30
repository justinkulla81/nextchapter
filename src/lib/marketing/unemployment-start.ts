import { STATE_UI } from '@/lib/data/state-ui'
import { ALL_STATE_CODES, stateName, stateSlug } from '@/lib/seo/states'

// The unemployment question on /after-a-layoff. Server side: STATE_UI is large, so the page passes the browser only these columns.

export interface UnemploymentState {
  code: string
  slug: string
  name: string
  maxWeekly: number | null
  maxWeeks: number | null
  agency: string | null
  fileUrl: string | null
}

function unemploymentState(code: string): UnemploymentState | null {
  const ui = STATE_UI[code]
  if (!ui) return null
  return { code, slug: stateSlug(code), name: stateName(code), maxWeekly: ui.maxWeeklyBenefit.value, maxWeeks: ui.maxWeeks.value, agency: ui.agencyName.value, fileUrl: ui.fileUrl.value }
}

export function unemploymentStates(): UnemploymentState[] {
  return ALL_STATE_CODES.map(unemploymentState).filter((s): s is UnemploymentState => s !== null)
}

/** The first step of the first-week plan email, for the answer they gave. Null when they did not answer: the plan keeps its own step. */
export function unemploymentStep(answerKey: string, stateCode: string): string | null {
  if (answerKey === 'ui-filed') return 'You have filed for unemployment, so keep it coming: certify on your state’s schedule and write down every job contact you make.'
  if (answerKey !== 'ui-not-filed' && answerKey !== 'ui-unsure') return null
  const s = unemploymentState(stateCode)
  if (!s) return null
  const pays = s.maxWeekly != null ? ` ${s.name} pays up to $${s.maxWeekly.toLocaleString('en-US')} a week.` : ''
  const unsure = answerKey === 'ui-unsure' ? ' Not sure you qualify? File anyway: the state decides.' : ''
  return `File for unemployment this week with ${s.agency ?? `the ${s.name} unemployment agency`}${s.fileUrl ? ` (${s.fileUrl})` : ''}.${pays}${unsure}`
}
