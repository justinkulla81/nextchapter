/**
 * The follow-up to the employer-HR layoff email (owner, 2026-12-19). The first 214 people got one email each and none replied; a cold
 * first email rarely draws the reply, so each HR contact who has not answered gets one short second note, in the same thread (same
 * subject), five days after the first. Never a third. Pure, so the rules and the words are tested.
 */
import { SIGN_OFF } from '@/lib/warn/layoff-alert-drafts'
import { bodyToHtml, isRecruitingTitle } from './plan'
import { WEEK_ASK, noteSignature } from './copy'
import { cleanEmployerName } from './employer-name'

/** Days after the first email that the follow-up becomes due. */
export const FOLLOW_UP_AFTER_DAYS = 5
/** A first email older than this gets no follow-up: a note two weeks late reads as a mail merge. */
export const FOLLOW_UP_UNTIL_DAYS = 12
/** The suffix on a follow-up edition's key, `<first edition key>-fu-<recipient id>`. */
export const FOLLOW_UP_KEY = '-fu-'

export const isFollowUpKey = (key: string) => key.includes(FOLLOW_UP_KEY)

export interface FirstSend {
  sentAt: Date | null
  repliedAt: Date | null
  bouncedAt: Date | null
  complainedAt: Date | null
  unsubscribedAt: Date | null
  /** The person's title at the employer, for the recruiter rule. */
  title: string | null
  /** The address is on the suppression list. */
  suppressed: boolean
  /** The person wrote to us (any subject) since the first email. */
  inboundSince: boolean
}

/** Why a first email gets no follow-up, or null when it is due. */
export function followUpSkip(s: FirstSend, now: Date): string | null {
  if (!s.sentAt) return 'not sent'
  const days = (now.getTime() - s.sentAt.getTime()) / 86_400_000
  if (days < FOLLOW_UP_AFTER_DAYS) return 'not due'
  if (days > FOLLOW_UP_UNTIL_DAYS) return 'too old'
  if (s.repliedAt || s.inboundSince) return 'replied'
  if (s.bouncedAt) return 'bounced'
  if (s.complainedAt || s.unsubscribedAt || s.suppressed) return 'opted out'
  if (isRecruitingTitle(s.title)) return 'recruiter'
  return null
}

/** The follow-up note: a reason to act before the last day, what the employer gets, and the same call ask. */
export function followUpCopy(employer: string): { body: string; bodyHtml: string } {
  const org = cleanEmployerName(employer)
  const body = [
    `Hi {{firstName}} - one more note about the people leaving ${org}.`,
    // Owner, 2026-12-20: free is for each person who joins; an employer has no free setup and no view of counts without a contract.
    'Each of them can join NextChapter free before their last day, with local openings matched to their skills.',
    WEEK_ASK,
    'Justin',
    noteSignature(SIGN_OFF),
  ].join('\n\n')
  return { body, bodyHtml: bodyToHtml(body) }
}
