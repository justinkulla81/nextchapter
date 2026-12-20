import { EmmaPanel, type EmmaView } from '@/components/higher-ed/EmmaPanel'

// Admin > Roster > Emma, with sample data, in its states. Set up shows the second step.
const connected = { state: 'connected', accountId: '1234567', publicKey: 'a1b2c3d4e5f6a7b8c9d0', groupName: 'Northfield Alumni', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: EmmaView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'Emma could not be reached.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { groups: [{ id: '150', name: 'Northfield Alumni (18,432)' }, { id: '151', name: 'Parents (2,210)' }], suggested: '150', message: 'The keys work. Now pick the group to bring in.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <EmmaPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
