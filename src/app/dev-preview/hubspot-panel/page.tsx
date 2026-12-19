import { HubSpotPanel, type HubSpotView } from '@/components/higher-ed/HubSpotPanel'

// Admin > Roster > HubSpot, with sample data, in its states.
const connected = { state: 'connected', listId: '611', listName: 'Alumni, all years', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: HubSpotView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The service key is missing a scope. Give it crm.lists.read, crm.objects.contacts.read and crm.schemas.contacts.read.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { ok: true, message: 'Connected to “Alumni, all years” with email and name, plus class year (class_year), major. The first sync runs tonight, or press Sync now.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <HubSpotPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
