// What the coach noticed about how a member works: when their messages get answered, courses, fractional work, and a goal they can
// reach. Each line is left out until there is enough to say it. Pure: coach.test.ts.

export interface SentMessage { hour: number | null; replied: boolean }

const MIN_PER_WINDOW = 8
const WINDOWS = [
  { key: 'morning', label: 'morning', from: 5, to: 12 },
  { key: 'afternoon', label: 'afternoon', from: 12, to: 17 },
  { key: 'evening', label: 'evening', from: 17, to: 24 },
] as const

/** "Morning messages get more replies", only with 8 or more sent in each of two windows and a clear gap between them. */
export function bestTimeLine(sent: SentMessage[]): string | null {
  const rows = WINDOWS.map((w) => {
    const mine = sent.filter((m) => m.hour !== null && m.hour >= w.from && m.hour < w.to)
    return { label: w.label, sent: mine.length, replied: mine.filter((m) => m.replied).length }
  }).filter((r) => r.sent >= MIN_PER_WINDOW)
  if (rows.length < 2) return null
  rows.sort((a, b) => b.replied / b.sent - a.replied / a.sent)
  const best = rows[0]
  const worst = rows[rows.length - 1]
  if (best.replied < 3 || best.replied / best.sent - worst.replied / worst.sent < 0.2) return null
  return `in the last 90 days, ${best.replied} of your ${best.sent} ${best.label} messages got a reply, and ${worst.replied} of ${worst.sent} ${worst.label} ones.`
}

export interface PlatformFact { kind: 'WORK' | 'LEARNING'; name: string; stage: string; courseTitle: string | null; quiet: boolean }

export function learningLine(rows: PlatformFact[], outreach: number): string | null {
  const mine = rows.filter((r) => r.kind === 'LEARNING')
  const done = mine.filter((r) => r.stage === 'COMPLETED').length
  const open = mine.filter((r) => r.stage === 'ENROLLED' || r.stage === 'LEARNING' || r.stage === 'EXAM_BOOKED')
  if (open.length >= 2 && outreach === 0) return `you have ${open.length} courses going and haven’t written to anyone in 4 weeks. Balance the two.`
  if (open[0]) return `${open[0].courseTitle ?? `your ${open[0].name} course`} is in progress. Finish it, then add it to your résumé.`
  if (done > 0) return `you’ve finished ${done === 1 ? 'a course' : `${done} courses`}. Make sure ${done === 1 ? 'it’s' : 'they’re'} on your résumé.`
  return null
}

export function fractionalLine(rows: PlatformFact[]): string | null {
  const mine = rows.filter((r) => r.kind === 'WORK')
  const active = mine.find((r) => ['ACCEPTED', 'WORKING', 'EARNING'].includes(r.stage) && !r.quiet)
  if (active) return `you’re active on ${active.name}. Add the work to your résumé as current experience.`
  const idle = mine.find((r) => r.stage === 'SIGNED_UP')
  if (idle) return `you signed up on ${idle.name}. The next step is to finish your profile and apply to one project.`
  return null
}
