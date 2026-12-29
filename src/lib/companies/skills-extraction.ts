// "Skills they hire for" extraction (Phase 2 Master Script, Part C, Prompt
// 2) — genuinely new, no existing utility to reuse. Two real options were
// available: a lightweight Anthropic call per posting, or a keyword-
// frequency scan over posting text. This picks keyword-frequency
// deliberately, flagged per this project's standing rule on metered-cost
// features:
//
// The nightly cron this feeds runs over every OPEN posting for every
// company with active listings — potentially hundreds to low thousands of
// rows a night, every night, forever. An LLM call per posting (or even
// batched per company) would be a real, recurring, volume-scaling cost with
// no natural cap, unlike the one-time-per-company-ever LLM lookups already
// running elsewhere (CompanySizeLookup/CompanyIndustryLookup — resolved
// once, cached permanently). A keyword-frequency scan costs nothing per run
// and is genuinely good enough for "ranked by frequency" — the spec's own
// bar — even though it will miss skills phrased in ways not in the
// vocabulary below. Revisit only if ranked accuracy against real postings
// proves too weak in practice; the vocabulary here is deliberately broad
// and easy to extend without switching approaches.

import onetTech from '@/lib/onet/tech-terms.json'

export const SKILL_TERMS: string[] = [
  // Finance / accounting
  'excel', 'sox', 'sarbanes-oxley', 'netsuite', 'sap', 'oracle', 'quickbooks', 'workday',
  'fp&a', 'gaap', 'ifrs', 'financial modeling', 'variance analysis', 'forecasting',
  'budgeting', 'treasury', 'audit', 'reconciliation', 'accounts payable', 'accounts receivable',
  'revenue recognition', 'consolidations', 'hyperion', 'anaplan', 'tableau', 'power bi',
  // Engineering / product / data
  'python', 'java', 'javascript', 'typescript', 'sql', 'aws', 'azure', 'gcp', 'kubernetes',
  'docker', 'react', 'node.js', 'ci/cd', 'devops', 'agile', 'scrum', 'jira', 'machine learning',
  'data pipeline', 'etl', 'snowflake', 'databricks', 'airflow', 'terraform', 'microservices',
  'rest api', 'graphql', 'salesforce', 'crm', 'a/b testing', 'roadmapping', 'figma',
  // Sales / marketing
  'hubspot', 'salesforce crm', 'seo', 'sem', 'google analytics', 'demand generation',
  'account-based marketing', 'crm management', 'pipeline management', 'quota', 'saas sales',
  'enterprise sales', 'channel partnerships', 'content strategy', 'brand strategy',
  // Ops / supply chain / HR
  'six sigma', 'lean', 'supply chain', 'logistics', 'procurement', 'vendor management',
  'inventory management', 'erp', 'project management', 'pmp', 'change management',
  'talent acquisition', 'hris', 'compensation planning', 'employee relations', 'onboarding',
  // Legal / compliance
  'contract negotiation', 'regulatory compliance', 'gdpr', 'hipaa', 'risk management',
  'due diligence', 'intellectual property', 'litigation',
  // Leadership / general
  'p&l ownership', 'cross-functional leadership', 'stakeholder management', 'm&a',
  'go-to-market', 'strategic planning', 'board reporting', 'team building',
]

// Plus the tools O*NET marks Hot Technology or In Demand (src/lib/onet/tech-terms.json,
// built by scripts/pivots/import-onet.ts from the O*NET Web Services import): named
// products ("tableau", "autocad", "kubernetes"), each with the ways postings write it,
// so a gap names a real tool rather than a loose keyword. Tools already in the list
// above are left to it; ambiguous everyday names are left out (tech-term-rules.ts).
const ONET_TERMS: { term: string; matchers: TermMatcher[] }[] = (onetTech as { terms: { term: string; aliases: string[] }[] }).terms.map((t) => ({
  term: t.term,
  matchers: t.aliases.map(termMatcher),
}))

// Word-boundary-ish check: good enough for multi-word terms and the handful of short ones (sql, aws, gcp) where a bare
// .includes() would risk matching inside an unrelated longer word. The plain substring test runs first: nearly every term is
// absent from a given posting, and it rules those out far faster than the pattern (the job import runs this on every posting sent).
interface TermMatcher { needle: string; pattern: RegExp }
function termMatcher(term: string): TermMatcher {
  return { needle: term.toLowerCase(), pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}(?:[^a-z0-9]|$)`, 'i') }
}
const named = (lower: string, m: TermMatcher) => lower.includes(m.needle) && m.pattern.test(lower)

const SKILL_MATCHERS = [...new Set(SKILL_TERMS)].map((term) => ({ term, matcher: termMatcher(term) }))

/** Every term the scan can return (the hand-written list, then O*NET tools). */
export const ALL_SKILL_TERMS: string[] = [...SKILL_TERMS, ...ONET_TERMS.map((t) => t.term)]

export interface RankedSkill {
  term: string
  count: number
}

// Ranks SKILL_TERMS by how many DISTINCT postings mention them (not raw
// occurrence count) — a term repeated five times in one posting shouldn't
// outrank a term mentioned once each in five different postings; the
// candidate-facing question is "how many of their open roles want this,"
// not "how often does this word appear."
export function extractTopSkills(postingTexts: string[], limit: number = 10): RankedSkill[] {
  const counts = new Map<string, number>()

  for (const text of postingTexts) {
    const lower = text.toLowerCase()
    for (const { term, matcher } of SKILL_MATCHERS) {
      if (named(lower, matcher)) counts.set(term, (counts.get(term) ?? 0) + 1)
    }
    for (const t of ONET_TERMS) {
      if (t.matchers.some((m) => named(lower, m))) counts.set(t.term, (counts.get(t.term) ?? 0) + 1)
    }
  }

  return Array.from(counts.entries())
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Candidate-facing gap flag (Prompt 3: "You match 7 of their top 10.
// Missing: SOX, NetSuite.") — pure set comparison against the candidate's
// own resumeKeywords, case-insensitive.
export function computeSkillGap(
  topSkills: RankedSkill[],
  candidateResumeKeywords: string[]
): { matched: string[]; missing: string[] } {
  const candidateLower = new Set(candidateResumeKeywords.map((k) => k.toLowerCase()))
  const matched: string[] = []
  const missing: string[] = []
  for (const skill of topSkills) {
    const has = Array.from(candidateLower).some(
      (k) => k.includes(skill.term.toLowerCase()) || skill.term.toLowerCase().includes(k)
    )
    if (has) matched.push(skill.term)
    else missing.push(skill.term)
  }
  return { matched, missing }
}
