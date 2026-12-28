import { MoodlePanel, type MoodleView } from '@/components/higher-ed/MoodlePanel'

// Admin > Roster > Moodle, with sample data, in its states. "Pick a cohort" shows the second step.
const connected = { state: 'connected', baseUrl: 'https://moodle.northfield.edu', cohortName: 'Alumni, all years', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: MoodleView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The token’s user can’t see cohorts or users. Give it a system role with moodle/cohort:view, moodle/user:viewdetails, moodle/user:viewalldetails and moodle/site:viewuseridentity.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { cohorts: [{ id: '3', name: 'Alumni, all years' }, { id: '7', name: 'Class of 2027' }, { id: '9', name: 'Current students' }], suggested: '3', message: 'The token works. Now pick the cohort to bring in.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <MoodlePanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
