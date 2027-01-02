// Dates for the member's upcoming interviews and calls, on their calendar's own clock. Pure: coach.test.ts.

const DAY = 86_400_000

/** The minutes the calendar's clock is ahead of UTC, from the stored local start and the instant it stands for. */
const offsetMs = (startLocal: string, start: Date) => new Date(`${startLocal}:00Z`).getTime() - start.getTime()

/** "today at 10 AM", "tomorrow at 2:30 PM", "Thursday at 10 AM", "January 12 at 9 AM". */
export function whenWords(startLocal: string, start: Date, now: Date): string {
  const localNow = new Date(now.getTime() + offsetMs(startLocal, start))
  const days = Math.round((Date.parse(`${startLocal.slice(0, 10)}T00:00:00Z`) - Date.parse(`${localNow.toISOString().slice(0, 10)}T00:00:00Z`)) / DAY)
  const at = new Date(`${startLocal}:00Z`)
  const h = at.getUTCHours()
  const m = at.getUTCMinutes()
  const time = `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`
  const day =
    days === 0 ? 'today'
    : days === 1 ? 'tomorrow'
    : days > 1 && days < 7 ? at.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
    : at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
  return `${day} at ${time}`
}

export interface UpcomingRow { eventType: string; confidence: string; companyName: string | null; answer: string | null }

/** Treated as a job interview: the member said so, or it says "interview" and names a company they applied to. */
export function isInterview(e: UpcomingRow): boolean {
  if (e.answer) return e.answer === 'interview'
  return e.eventType === 'INTERVIEW' && e.confidence === 'high' && !!e.companyName
}

/** Worth asking about: it might be a job interview and they have not said. */
export function shouldAsk(e: UpcomingRow): boolean {
  return !e.answer && !isInterview(e) && (e.eventType === 'INTERVIEW' || !!e.companyName)
}
