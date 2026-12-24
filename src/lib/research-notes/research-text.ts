// Pure helpers for research@: how a note is stored, when one counts for the employment report, what the receipt says.
// No I/O, so they can be tested alone. The sweep is research-inbox.ts; the AI step is extract-notes.ts.

export const RESEARCH_ADDRESS = 'research@launchyournextchapter.com'
export const RESEARCH_ADMIN_URL = 'https://launchyournextchapter.com/support/admin/digest#research-notes'

/** Notes are ResearchLibraryItem rows; discoveryTopic says they came from research@ and what they are about. */
export const RESEARCH_TOPIC_PREFIX = 'Sent to research@'
export const RESEARCH_SUBJECTS = ['jobs', 'market', 'ai'] as const
export type ResearchSubject = (typeof RESEARCH_SUBJECTS)[number]
export const SUBJECT_LABEL: Record<ResearchSubject, string> = { jobs: 'Jobs and hiring', market: 'Market and economy', ai: 'AI and work' }

export const researchTopic = (subject: ResearchSubject) => `${RESEARCH_TOPIC_PREFIX} · ${subject}`
export function subjectOf(topic: string | null | undefined): ResearchSubject | null {
  return RESEARCH_SUBJECTS.find((s) => topic === researchTopic(s)) ?? null
}

export const SOURCE_KINDS = ['academic', 'official', 'industry', 'news', 'opinion', 'other'] as const
export type ResearchSourceKind = (typeof SOURCE_KINDS)[number]

/** "Current" for the report: published in the last 12 months. */
export const REPORT_MAX_AGE_DAYS = 365

/** YYYY-MM-DD, YYYY-MM or YYYY as a date; null for anything else or a date in the future. */
export function parsePublished(value: string | null | undefined, now = new Date()): Date | null {
  const m = value?.trim().match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2] ?? 1), Number(m[3] ?? 1)]
  const date = new Date(Date.UTC(y, mo - 1, d))
  if (y < 1900 || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || date > now) return null
  return date
}

/** Owner rule (2026-12-24): a note goes to the employment report only if it is academic, current and judged worthy. */
export function countsForReport(note: { sourceKind: ResearchSourceKind; reportWorthy: boolean; published: Date | null }, now = new Date()): boolean {
  if (note.sourceKind !== 'academic' || !note.reportWorthy || !note.published) return false
  return now.getTime() - note.published.getTime() <= REPORT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000
}

const FRAGMENT = '#nc-research'
/** Stored url. The fragment keeps a note from blocking the same article sent to news@, which matches on the exact address. */
export function noteUrl(gmailMessageId: string, n: number, sourceUrl: string | null): string {
  return sourceUrl ? `${sourceUrl.split('#')[0]}${FRAGMENT}` : `research:${gmailMessageId}:${n}`
}
/** The page to open for a stored note, or null when it came from a PDF, a screenshot or the email itself. */
export const noteLink = (url: string): string | null => (/^https?:\/\//.test(url) ? url.replace(/#nc-research$/, '') : null)

/** The summary with its facts as bullets: one text, so search covers both. */
export function noteBody(summary: string, facts: string[]): string {
  return [summary.trim(), ...facts.map((f) => f.trim()).filter(Boolean).map((f) => `- ${f}`)].join('\n')
}

export interface ResearchReceiptItem {
  title: string
  body: string | null
  subject: ResearchSubject | null
  forReport: boolean
  /** Why it needs a look, or null when it was read and filed normally. */
  problem: string | null
  alreadyFiled?: boolean
}

export function researchReceiptText(items: ResearchReceiptItem[], failed = false): string {
  const lines = ['Received your email to research@.', '']
  if (failed) lines.push('Something went wrong while saving it, so part or all of it is missing. Send it again as a new email.', '')
  if (!items.length && failed) {
    lines.push('Nothing was saved.')
  } else if (!items.length) {
    lines.push('It had no link, PDF, screenshot or text to read, so nothing was saved. Send it again with the material in it.')
  } else {
    lines.push(`Saved to the research library (${items.length}):`, '')
    for (const i of items) {
      lines.push(`- ${i.title}`)
      if (i.alreadyFiled) {
        lines.push('  Already in the library, so it was not saved twice.')
        continue
      }
      if (i.body) lines.push(...i.body.split('\n').map((l) => `  ${l}`))
      if (i.problem) lines.push(`  ${i.problem}`)
      lines.push(`  ${i.subject ? `Filed under ${SUBJECT_LABEL[i.subject]}. ` : ''}${i.forReport ? 'Also marked for the monthly employment report.' : 'Not marked for the employment report.'}`)
    }
    lines.push('', 'Nothing here is published or emailed to anyone.')
  }
  lines.push('', `Search the library: ${RESEARCH_ADMIN_URL}`)
  return lines.join('\n')
}
