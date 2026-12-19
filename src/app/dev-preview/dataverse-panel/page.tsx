import { DataversePanel, type DataverseView } from '@/components/higher-ed/DataversePanel'

// Admin > Roster > Anthology Reach / Raise, with sample data, in its states.
const connected = { state: 'connected', product: 'REACH', envUrl: 'https://samplecollege.crm.dynamics.com', tenantId: 'samplecollege.onmicrosoft.com', clientId: '00000000-0000-0000-0000-000000000001', viewName: 'Alumni with email', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: DataverseView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The view has no email (emailaddress1) column. Add it to the view in Dynamics.' } },
  { title: 'Needs reconnect', view: { ...connected, product: 'RAISE', needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect(_prev: unknown, formData: FormData) {
  'use server'
  if (formData.get('viewId')) return { ok: true, message: 'Sample only.' }
  return {
    message: 'Connected. Now pick the view that lists your alumni.',
    views: ['Active Contacts', 'Alumni with email', 'All alumni', 'Donors this year', 'My Contacts', 'Inactive Contacts'].map((name, i) => ({ id: `00000000-0000-0000-0000-00000000000${i}`, name })),
  }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <DataversePanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
