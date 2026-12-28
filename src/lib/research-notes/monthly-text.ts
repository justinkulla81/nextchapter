import { emailDocument, escapeHtml, buttonHtml } from '@/lib/help/email-layout'
import { RESEARCH_ADMIN_URL, RESEARCH_SUBJECTS, SUBJECT_LABEL, noteLink, subjectOf } from './research-text'
import { STORIES_ADMIN_URL, storiesCount, type Playbook } from '@/lib/stories/story-text'

// Pure parts of the owner's monthly research@ summary: which month, and what the email says. The run is monthly-summary.ts.

/** Sent on the 1st; the 2nd and 3rd are there only to retry a run that failed. */
export const LAST_RETRY_DAY = 3

/** The calendar month before `now` (UTC). */
export function previousMonth(now: Date): { key: string; label: string; start: Date; end: Date } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  return { key: start.toISOString().slice(0, 7), label: start.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }), start, end }
}

export interface MonthlyNote {
  id: string
  title: string | null
  summary: string | null
  url: string
  discoveryTopic: string | null
  newsSource: string | null
  newsArticleDate: Date | null
  forReport: boolean
}

export interface MonthlySynthesis {
  overview: string
  /** `notes` are indexes into the month's notes. */
  themes: { heading: string; takeaway: string; notes: number[] }[]
  uses: { action: string; why: string; notes: number[] }[]
}

const P = 'margin:0 0 14px;font-size:16px;line-height:1.6'
const SMALL = 'font-size:13px;line-height:1.5;color:#55606e'
const H = 'margin:22px 0 8px;font-size:18px;line-height:1.35'

function sourceName(n: MonthlyNote): string {
  return n.newsSource || n.title || 'Your note'
}
function linked(n: MonthlyNote, label: string): string {
  const href = noteLink(n.url)
  return href ? `<a href="${escapeHtml(href)}" style="color:#1d4e89">${escapeHtml(label)}</a>` : escapeHtml(label)
}
function cites(notes: MonthlyNote[], indexes: number[]): string {
  const used = [...new Set(indexes)].flatMap((i) => (notes[i] ? [linked(notes[i], sourceName(notes[i]))] : []))
  return used.length ? ` <span style="${SMALL}">(${used.join(', ')})</span>` : ''
}

/** stories@ in the same email, so the owner gets one summary a month: how many came in, and the playbook across all of them. */
export interface MonthlyStories { count: number; playbook: Playbook | null }

function storiesHtml({ count, playbook }: MonthlyStories): string {
  const parts = [`<h2 style="${H}">Career stories (${count} new)</h2>`]
  if (playbook) {
    parts.push(`<p style="${P}">${escapeHtml(playbook.overview)}</p>`)
    for (const [label, points] of [['What to do', playbook.dos], ['What not to do', playbook.donts]] as const) {
      if (!points.length) continue
      parts.push(`<p style="margin:12px 0 4px;font-size:14px;font-weight:700">${label}</p><ul style="margin:0 0 8px;padding-left:20px">`)
      for (const p of points.slice(0, 5)) parts.push(`<li style="margin:0 0 6px;font-size:15px;line-height:1.5">${label === 'What not to do' ? 'Don\'t ' : ''}${escapeHtml(p.point)} <span style="${SMALL}">(${storiesCount(p.stories)})</span></li>`)
      parts.push('</ul>')
    }
  }
  parts.push(buttonHtml('Open the career stories', STORIES_ADMIN_URL))
  return parts.join('\n')
}

/** The email. Without a synthesis (the AI step failed to the last retry) it is the month's list on its own. */
export function monthlyResearchEmail(monthLabel: string, notes: MonthlyNote[], total: number, synthesis: MonthlySynthesis | null, stories: MonthlyStories | null = null): { subject: string; html: string } {
  const parts: string[] = []
  if (synthesis) {
    parts.push(`<p style="${P}">${escapeHtml(synthesis.overview)}</p>`)
    if (synthesis.themes.length) {
      parts.push(`<h2 style="${H}">What it adds up to</h2>`)
      for (const t of synthesis.themes) parts.push(`<p style="${P}"><strong>${escapeHtml(t.heading)}.</strong> ${escapeHtml(t.takeaway)}${cites(notes, t.notes)}</p>`)
    }
    if (synthesis.uses.length) {
      parts.push(`<h2 style="${H}">Ways to use it</h2><ul style="margin:0 0 14px;padding-left:20px">`)
      for (const u of synthesis.uses) parts.push(`<li style="margin:0 0 10px;font-size:16px;line-height:1.55"><strong>${escapeHtml(u.action)}</strong> ${escapeHtml(u.why)}${cites(notes, u.notes)}</li>`)
      parts.push('</ul>')
    }
  } else if (notes.length) {
    parts.push(`<p style="${P}">The written summary could not be produced this month, so here is everything you sent.</p>`)
  }
  if (notes.length) parts.push(`<h2 style="${H}">Everything you sent (${total})</h2>`)
  for (const group of [...RESEARCH_SUBJECTS, null]) {
    const rows = notes.filter((n) => subjectOf(n.discoveryTopic) === group)
    if (!rows.length) continue
    parts.push(`<p style="margin:12px 0 4px;font-size:14px;font-weight:700">${group ? SUBJECT_LABEL[group] : 'Saved but not summarized'}</p><ul style="margin:0 0 8px;padding-left:20px">`)
    for (const n of rows) {
      const when = n.newsArticleDate?.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
      const meta = [n.newsSource, when, n.forReport ? 'on the employment report list' : null].filter(Boolean).join(', ')
      parts.push(`<li style="margin:0 0 6px;font-size:15px;line-height:1.5">${linked(n, n.title || 'Untitled')}${meta ? ` <span style="${SMALL}">${escapeHtml(meta)}</span>` : ''}</li>`)
    }
    parts.push('</ul>')
  }
  if (total > notes.length) parts.push(`<p style="${SMALL}">The newest ${notes.length} are listed; the rest are in the library.</p>`)
  if (notes.length) parts.push(buttonHtml('Open the research library', RESEARCH_ADMIN_URL))
  if (stories) parts.push(storiesHtml(stories))
  const what = [notes.length && `${total} ${total === 1 ? 'item' : 'items'}`, stories && storiesCount(stories.count)].filter(Boolean).join(', ')
  const subject = `Your research for ${monthLabel}: ${what}`
  return {
    subject,
    html: emailDocument({
      preheader: synthesis?.overview.slice(0, 140) ?? subject,
      label: 'Research summary',
      bodyHtml: parts.join('\n'),
      footer: 'From what you emailed to research@ and stories@. Sent only to you.',
    }),
  }
}
