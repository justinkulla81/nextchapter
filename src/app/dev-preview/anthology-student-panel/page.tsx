import { AnthologyStudentPanel, type AnthologyStudentView } from '@/components/higher-ed/AnthologyStudentPanel'

// Admin > Roster > Anthology Student, with sample data, in its states.
const connected = { state: 'connected', apiRoot: 'https://samplecollege.campusnexus.cloud', filter: "SchoolStatus/Code eq 'GRAD'", affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: AnthologyStudentView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'Anthology Student answered 400: Could not find a property named SchoolStatus. Check the filter.' } },
  { title: 'Needs reconnect', view: { ...connected, filter: '', needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { ok: true, message: 'Connected. Fields found: email, name, student number, other email, graduation year. The first sync runs tonight, or press Sync now.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <AnthologyStudentPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
