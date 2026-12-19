import { SalesforcePanel, type SalesforceView } from '@/components/higher-ed/SalesforcePanel'

// Admin > Roster > Salesforce Education Cloud, with sample data, in its states.
const connected = { state: 'connected', host: 'samplecollege.my.salesforce.com', clientId: '3MVG9SampleConsumerKey000000000000', listViewName: 'Alumni with email', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: SalesforceView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The org has used its API calls for the day. The sync tries again tomorrow.' } },
  { title: 'Needs reconnect', view: { ...connected, affiliation: 'STUDENT', needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect(_prev: unknown, formData: FormData) {
  'use server'
  if (formData.get('listViewId')) return { ok: true, message: 'Sample only.' }
  return {
    message: 'Connected. Now pick the Contact list view to bring in.',
    views: ['All Contacts', 'Alumni with email', 'Class of 2020 to 2025', 'Current students', 'Recently Viewed Contacts'].map((name, i) => ({ id: `00B5e00000Sample${i}`, name })),
  }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <SalesforcePanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
