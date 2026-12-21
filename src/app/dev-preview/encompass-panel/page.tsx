import { EncompassPanel, type EncompassView } from '@/components/higher-ed/EncompassPanel'

// Admin > Roster > Anthology Encompass, with sample data, in its states.
const connected = { state: 'connected', region: 'US', columns: ['email from pref_email', 'first name from first_name', 'last name from last_name', 'class year from class_year', 'deceased from is_deceased'], syncedThrough: '2019-06-30T00:00:00Z', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: EncompassView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected, first sync part way', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, syncedThrough: '2026-12-19T09:02:00Z', lastError: 'Encompass took more than three minutes to answer.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function noopSave() {
  'use server'
  return { ok: true, message: 'Sample only.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <EncompassPanel view={v.view} connect={noopSave} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
