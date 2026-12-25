// Pure helpers for stories@: stages and themes, the check that nobody is identifiable, what the receipt says.
// No I/O, so they can be tested alone. The sweep is stories-inbox.ts; the AI steps are extract-stories.ts and playbook.ts.

export const STORIES_ADDRESS = 'stories@launchyournextchapter.com'
export const STORIES_ADMIN_URL = 'https://launchyournextchapter.com/support/admin/stories'

/** Where in the transition the person is when they tell it. */
export const STORY_STAGES = ['laid_off', 'searching', 'landed', 'reflection'] as const
export type StoryStage = (typeof STORY_STAGES)[number]
export const STAGE_LABEL: Record<StoryStage, string> = {
  laid_off: 'Getting laid off',
  searching: 'The job search',
  landed: 'Finding a job',
  reflection: 'Looking back',
}

/** A fixed list, so the same theme is counted the same way every month. */
export const STORY_THEMES = {
  layoff_handling: 'How the layoff was handled',
  emotions: 'Emotions and confidence',
  identity: 'Identity and purpose',
  money: 'Money, severance and benefits',
  support: 'Family, friends and community',
  networking: 'Networking and referrals',
  applications: 'Applying and hearing nothing',
  resume_linkedin: 'Résumé and LinkedIn',
  interviews: 'Interviews',
  recruiters: 'Recruiters and employers’ behavior',
  search_length: 'How long it takes',
  routine: 'Routine and staying organized',
  pivot: 'Changing careers or direction',
  skills_ai: 'New skills and AI',
  age_bias: 'Age and bias',
  contract_own_business: 'Contract work or own business',
  offer: 'Offers, pay and trade-offs',
  new_job: 'Starting the new job',
} as const
export type StoryTheme = keyof typeof STORY_THEMES
export const THEME_KEYS = Object.keys(STORY_THEMES) as [StoryTheme, ...StoryTheme[]]
export const themeLabel = (key: string): string => STORY_THEMES[key as StoryTheme] ?? key
export const stageLabel = (key: string): string => STAGE_LABEL[key as StoryStage] ?? key

/** The profile behind a story. Each is filled only from what the person said or showed. */
export const STORY_DETAILS = {
  role: 'Role',
  level: 'Level and experience',
  employerType: 'Kind of employer',
  region: 'Region',
  pay: 'Pay',
  layoff: 'How the job ended',
  severance: 'Severance and benefits',
  timeOut: 'Time out of work',
  search: 'Search so far',
  dayToDay: 'What the days look like',
  challenges: 'Challenges',
  feelings: 'How they felt',
  helped: 'What helped',
  newJob: 'The new job',
} as const
export type StoryDetails = Partial<Record<keyof typeof STORY_DETAILS, string>>
export const DETAIL_KEYS = Object.keys(STORY_DETAILS) as (keyof typeof STORY_DETAILS)[]
/** The filled-in details as [label, text], in a fixed order. */
export const detailLines = (details: unknown): [string, string][] =>
  DETAIL_KEYS.flatMap((k) => {
    const v = (details as StoryDetails | null)?.[k]
    return v ? [[STORY_DETAILS[k], v] as [string, string]] : []
  })

/** A LinkedIn profile address exactly as the material shows it, made into a link; null for anything else. */
export function linkedInProfile(value: string): string | null {
  const m = value.trim().match(/^(?:https?:\/\/)?(?:[\w-]+\.)?linkedin\.com\/in\/([\w%-]+)/i)
  return m ? `https://www.linkedin.com/in/${m[1]}` : null
}
/** A screenshot shows a name, not an address, so this opens LinkedIn's own search for the person. */
export const linkedInSearch = (name: string, hint: string | null): string =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([name, hint].filter(Boolean).join(' ').slice(0, 120))}`
/** Opens the original email in the owner's Gmail. */
export const gmailLink = (rfcMessageId: string): string => `https://mail.google.com/mail/#search/${encodeURIComponent(`rfc822msgid:${rfcMessageId.replace(/^<|>$/g, '')}`)}`

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Replaces any identifier from the source that slipped into the anonymized text, and says how many were found.
 * `people` are also checked word by word (a first or last name alone gives someone away). Matching is case-sensitive, so an
 * employer called "Target" does not hit the word "target".
 */
export function scrub(texts: string[], ids: { people: string[]; other: string[] }): { texts: string[]; found: number } {
  const terms = [...ids.people, ...ids.people.flatMap((p) => p.split(/\s+/)), ...ids.other]
    .map((t) => t.trim().replace(/^[^\p{L}\p{N}@]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((t) => t.length >= 2)
  if (!terms.length) return { texts, found: 0 }
  const unique = [...new Set(terms)].sort((a, b) => b.length - a.length)
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${unique.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`, 'gu')
  let found = 0
  return { texts: texts.map((t) => t.replace(re, () => (found++, '[removed]'))), found }
}

/** A LinkedIn page needs a login, so a link to one cannot be read; a screenshot can. */
export const hasLinkedInLink = (text: string) => /https?:\/\/(?:[\w-]+\.)*(?:linkedin\.com|lnkd\.in)\//i.test(text)

export interface StoryReceiptItem {
  title: string
  who: string
  story: string
  stage: string
  themes: string[]
  industry: string | null
  details: StoryDetails
  dos: string[]
  donts: string[]
  reviewReason: string | null
}

export function storiesReceiptText(items: StoryReceiptItem[], problems: string[] = []): string {
  const lines = ['Received your email to stories@.', '']
  if (items.length) {
    lines.push(`Saved ${items.length === 1 ? 'one story' : `${items.length} stories`}, in our words and without names. Who it was and the link are kept privately on the page below:`, '')
    for (const i of items) {
      lines.push(`- ${i.title}`, `  ${i.who}. ${i.story}`)
      if (i.industry) lines.push(`  Industry: ${i.industry}`)
      for (const [label, text] of detailLines(i.details)) lines.push(`  ${label}: ${text}`)
      for (const d of i.dos) lines.push(`  Do: ${d}`)
      for (const d of i.donts) lines.push(`  Don't: ${d}`)
      lines.push(`  Filed under ${stageLabel(i.stage)}. Themes: ${i.themes.map(themeLabel).join(', ') || 'none'}.`)
      if (i.reviewReason) lines.push(`  Waiting for your look before it is used: ${i.reviewReason}`)
    }
  } else {
    lines.push('No story was saved.')
  }
  if (problems.length) lines.push('', ...problems)
  lines.push('', `Stories, themes and advice: ${STORIES_ADMIN_URL}`)
  return lines.join('\n')
}

export interface PlaybookPoint { point: string; why: string; stories: number }
export interface Playbook {
  overview: string
  themes: { heading: string; takeaway: string; stories: number }[]
  dos: PlaybookPoint[]
  donts: PlaybookPoint[]
}
/** Fewer stories than this is a few anecdotes, not a pattern. */
export const PLAYBOOK_MIN_STORIES = 3

export const storiesCount = (n: number) => `${n} ${n === 1 ? 'story' : 'stories'}`

/** How many different real stories a point rests on: the model's list, without repeats or numbers that do not exist. */
export const countCited = (indexes: number[], total: number) => new Set(indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < total)).size
