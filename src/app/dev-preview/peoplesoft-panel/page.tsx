import { PeopleSoftPanel, type PeopleSoftView } from '@/components/higher-ed/PeopleSoftPanel'

// Admin > Roster > PeopleSoft Campus Solutions, with sample data, in its states.
const connected = { state: 'connected', host: 'cs.samplecollege.edu', queryName: 'NC_ALUMNI', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: PeopleSoftView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The query has no EMAIL_ADDR field. Add it in Query Manager.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { ok: true, message: 'Connected to NC_ALUMNI. Fields found: EMPLID, email, name, class year, degree, major. The first sync runs tonight, or press Sync now.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <PeopleSoftPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
