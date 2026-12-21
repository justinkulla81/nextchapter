import { HivebritePanel, type HivebriteView } from '@/components/higher-ed/HivebritePanel'

// Admin > Roster > Hivebrite, with sample data, in its states.
const connected = { state: 'connected', zone: 'us', clientId: 'nc-roster-7f3a9c', members: 18432, firstReadDone: true, affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: HivebriteView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected, first read under way', view: { ...connected, firstReadDone: false } },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The Service App can’t list users. The admin who owns it needs the user management permission, and the community needs API access on its plan.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { ok: true, message: 'Connected. 18,432 members start coming in tonight, or press Sync now.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <HivebritePanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
