// Pure helpers for advice@: how a tip is stored, which tips may go out, what the email and the receipt say.
// No I/O, so they can be tested alone. The sweep is advice-inbox.ts; the AI step is extract-tips.ts.

export const ADVICE_ADDRESS = 'advice@launchyournextchapter.com'
export const ADVICE_ADMIN_URL = 'https://launchyournextchapter.com/support/admin/digest#advice-tips'

/** Tips are ResearchLibraryItem rows; discoveryTopic says they came from advice@ and whether they are evergreen or dated. */
export const ADVICE_TOPIC_PREFIX = 'Sent to advice@'
export type AdviceKind = 'tip' | 'trend'
export const adviceTopic = (kind: AdviceKind) => `${ADVICE_TOPIC_PREFIX} · ${kind}`
export const isAdviceTopic = (topic: string | null | undefined) => !!topic?.startsWith(ADVICE_TOPIC_PREFIX)

/** A tip about what is in demand right now ("recruiters are asking for X") goes stale; an evergreen tip does not. */
export const TREND_MAX_AGE_DAYS = 30

/** Who the advice came from, as the email names it. Never a person's name: the source is a kind of person, not who. */
export type AdviceSource = 'job_seeker' | 'recruiter' | 'hiring_manager' | 'article' | 'other'

export function sourceLabel(source: AdviceSource): string {
  switch (source) {
    case 'job_seeker':
      return 'From a job seeker who shared what worked'
    case 'recruiter':
      return 'From a recruiter'
    case 'hiring_manager':
      return 'From a hiring manager'
    case 'article':
      return 'From an article on job searching'
    default:
      return 'From the NextChapter team'
  }
}

/** The source sits in suggestedAction's first line ("source: recruiter"), so the email can say where a tip came from. */
export function sourceFromNote(note: string | null | undefined): AdviceSource {
  const m = note?.match(/^source: (job_seeker|recruiter|hiring_manager|article|other)\b/)
  return (m?.[1] as AdviceSource | undefined) ?? 'other'
}

/** Stored url of a tip: the article it came from (with a fragment, so it never collides with a news@ row), or a placeholder. */
export function tipUrl(gmailMessageId: string, n: number, articleUrl: string | null): string {
  return articleUrl ? `${articleUrl.split('#')[0]}#nc-advice-${n}` : `advice:${gmailMessageId}:${n}`
}

/** Only a real web page is linked from the email; a screenshot or recruiter email has nothing to link to. */
export const tipHasLink = (url: string) => /^https?:\/\//.test(url)

export interface AdviceReceiptTip {
  headline: string
  tip: string
  source: AdviceSource
  kind: AdviceKind
  queued: boolean
  reason: string
}

/** The receipt sent back to the owner: each tip pulled out, and whether it goes to candidates or waits for a look. */
export function adviceReceiptText(tips: AdviceReceiptTip[], opts: { images: number; links: number; ahead: number; summary: string | null }): string {
  const lines = ['Received your email to advice@.', '']
  const read = [opts.images && `${opts.images} screenshot${opts.images === 1 ? '' : 's'}`, opts.links && `${opts.links} link${opts.links === 1 ? '' : 's'}`]
    .filter(Boolean)
    .join(' and ')
  if (!tips.length) {
    lines.push(`Read the email${read ? ` (${read})` : ''} and found no job-search tip to pass on to candidates.`)
    if (opts.summary) lines.push(opts.summary)
    lines.push('', 'If there is one, send it again with a line on what the tip is.')
  } else {
    lines.push(`Read the email${read ? ` (${read})` : ''}. ${tips.length === 1 ? 'The tip' : `The ${tips.length} tips`} pulled out of it, in our words and without anyone's name:`, '')
    for (const t of tips) {
      lines.push(`- ${t.headline}`)
      lines.push(`  ${t.tip}`)
      lines.push(`  ${sourceLabel(t.source)}. ${t.queued ? `Queued for the Tuesday candidate email${t.kind === 'trend' ? ` (dated: it goes out within ${TREND_MAX_AGE_DAYS} days or not at all)` : ''}.` : `Waiting for your OK before it goes to candidates: ${t.reason}`}`)
    }
    const queued = tips.filter((t) => t.queued).length
    if (queued) lines.push('', `One tip goes out each Tuesday, oldest first. ${opts.ahead === 0 ? 'Nothing is ahead of these.' : `${opts.ahead} tip${opts.ahead === 1 ? ' is' : 's are'} ahead of these.`}`)
  }
  lines.push('', `Approve, dismiss or change any of it: ${ADVICE_ADMIN_URL}`)
  return lines.join('\n')
}
