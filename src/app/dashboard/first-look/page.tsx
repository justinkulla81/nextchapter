import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { Squiggle } from '@/components/ui/squiggle'
import { CoachCard } from '@/components/dashboard/weekly-coach/CoachCard'
import { FirstReadWait } from '@/components/dashboard/weekly-coach/FirstReadWait'
import { InterviewQuestion } from '@/components/dashboard/weekly-coach/InterviewQuestion'
import { getDashboardProfile } from '@/lib/dashboard/get-dashboard-data'
import { effectiveJourney, getJourney } from '@/lib/journey/journey'
import { firstReadRunning, loadScanStatus } from '@/lib/onboarding/scan-counts'
import { describeFindings } from '@/lib/onboarding/scan-reveal'
import { captureServerEvent } from '@/lib/posthog/server'
import { loadCoachList } from '@/lib/weekly-coach/list'
import { commitCoachShown, loadCoach } from '@/lib/weekly-coach/load'

export const metadata: Metadata = { title: 'Where your search stands' }

// Right after a member connects Gmail and Calendar for the first time: what we found, one question if we need one, and the one thing to
// do next. Everything here is also on Home, so nothing is lost by leaving.
export default async function FirstLookPage() {
  const profile = await getDashboardProfile()
  const [scan, reading] = await Promise.all([loadScanStatus(profile.id), firstReadRunning(profile.id)])
  if (scan.state === 'not_connected') redirect('/dashboard')

  const journey = effectiveJourney(profile)
  const searching = !journey || getJourney(journey).searching
  const [coach, list] = reading
    ? [null, null]
    : await Promise.all([searching ? loadCoach(profile.id).catch(() => null) : null, loadCoachList(profile.id).catch(() => null)])
  const question = list?.today.find((i) => i.askEventId)
  const findings = describeFindings(scan.counts)
  const showCoach = coach && !coach.acted ? coach : null

  if (!reading) {
    after(async () => {
      captureServerEvent(profile.id, 'first_look_viewed', { ...scan.counts, coachKind: showCoach?.view.kind ?? null, askedInterview: !!question })
      if (showCoach) await commitCoachShown(profile.id, showCoach).catch(() => null)
    })
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink text-balance sm:text-4xl">
          {profile.firstName ? `${profile.firstName}, here’s` : 'Here’s'} where your search stands.
        </h1>
        <Squiggle />
      </header>

      {reading ? <FirstReadWait /> : findings.length > 0 ? (
        <section aria-labelledby="found" className="space-y-3 rounded-2xl border border-border bg-white p-5 sm:p-7">
          <h2 id="found" className="font-display text-xl font-semibold text-ink">What we found in your Gmail and calendar</h2>
          <ul className="list-disc space-y-1 pl-5 text-base text-ink">{findings.map((f) => <li key={f.key}>{f.title}</li>)}</ul>
        </section>
      ) : (
        <p className="text-base text-ink">You’re connected. We didn’t find any job-search emails or meetings yet. From now on, we’ll log them for you.</p>
      )}

      {question?.askEventId && (
        <section className="rounded-2xl border border-border bg-white p-5 sm:p-7">
          <InterviewQuestion eventId={question.askEventId} fact={question.fact} />
        </section>
      )}
      {showCoach && <CoachCard view={showCoach.view} />}

      <p><Link href="/dashboard" className="text-base font-medium text-brand underline underline-offset-4">Go to Home</Link></p>
    </div>
  )
}
