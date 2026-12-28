// The three numbers for the AI-assistant channel: tool calls per day per tool (AnalyticsEvent mcp_tool_called), directory
// listing status, and citation share on the weekly citation prompts grouped by what the person is trying to do.

export const MCP_TOOL_EVENT = 'mcp_tool_called'

export type CitationGroup = 'job_search' | 'career' | 'resume'

export const CITATION_GROUP_LABEL: Record<CitationGroup, string> = { job_search: 'Job search', career: 'Career', resume: 'Résumé' }

// Keys of CITATION_PROMPTS (src/lib/ai-visibility/prompts.ts). A key in no group is a layoff-data or other question and is not counted here.
const GROUPS: Record<CitationGroup, string[]> = {
  resume: ['resume-after-layoff', 'resume-ai-ats', 'resume-help-senior', 'cover-letter-ai'],
  job_search: ['executive-job-sites', 'companies-hiring-senior', 'hidden-job-market', 'job-search-tracker', 'jobs-over-50', 'job-search-scams'],
  career: ['job-transition-platform', 'career-change-ai', 'career-coach-transition', 'skills-gap', 'ai-retraining', 'ai-skills-jobs', 'interview-prep-senior', 'networking-laid-off', 'linkedin-laid-off', 'salary-check'],
}

export function citationGroupOf(promptKey: string): CitationGroup | null {
  for (const g of Object.keys(GROUPS) as CitationGroup[]) if (GROUPS[g].includes(promptKey)) return g
  return null
}

export function citationShare(results: { promptKey: string; cited: boolean; error: string | null }[]): Record<CitationGroup, { asked: number; cited: number }> {
  const out: Record<CitationGroup, { asked: number; cited: number }> = { job_search: { asked: 0, cited: 0 }, career: { asked: 0, cited: 0 }, resume: { asked: 0, cited: 0 } }
  for (const r of results) {
    const g = citationGroupOf(r.promptKey)
    if (!g || r.error) continue
    out[g].asked++
    if (r.cited) out[g].cited++
  }
  return out
}

/** Where each directory submission stands. Edit by hand when a status changes; nothing is submitted until the owner approves. */
export const DIRECTORY_LISTINGS: { name: string; where: string; status: 'not_submitted' | 'submitted' | 'in_review' | 'listed' | 'rejected' }[] = [
  { name: 'Claude connectors directory', where: 'https://claude.ai/directory/manage', status: 'submitted' }, // Approved as a community connector 2026-12-28; publish from https://claude.ai/admin-settings/directory/submissions/nextchapter
  { name: 'ChatGPT plugin directory', where: 'https://platform.openai.com/plugins', status: 'not_submitted' },
  // Google's Connected Apps Platform (Gemini app and Search), a preview you apply to (opened 2026-10-28).
  { name: 'Google Connected Apps (Gemini)', where: 'https://connected.google.com/console/help/?apply', status: 'not_submitted' },
]

const SITE_ORIGIN = 'https://launchyournextchapter.com'

/**
 * Tags every link to our own site in a tool's answer (utm_source=nextchapter_mcp, utm_campaign=<tool>), so visits an assistant
 * sends are counted by tool and the scorecard sees captures from the channel, not only sessions (docs/growth-plan-2026-12.md §4.2).
 * Other sites' links and links that already carry a utm_source are left as they are. Pure.
 */
export function tagSiteLinks<T>(data: T, tool: string): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      if (!v.startsWith(SITE_ORIGIN) || /[?&]utm_source=/.test(v)) return v
      const [base, hash] = v.split('#')
      const sep = base.includes('?') ? '&' : '?'
      return `${base}${sep}utm_source=nextchapter_mcp&utm_medium=assistant&utm_campaign=${encodeURIComponent(tool)}${hash !== undefined ? `#${hash}` : ''}`
    }
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    return v
  }
  return walk(data) as T
}
