import { EntraPanel, type EntraView } from '@/components/higher-ed/EntraPanel'

// Admin > Roster > Microsoft 365 groups, with sample data, in its states. Set up shows the second step.
const connected = { state: 'connected', tenantId: '9b1c2d3e-4f5a-4b6c-8d7e-0f1a2b3c4d5e', clientId: '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b', groupName: 'Alumni (email for life)', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: EntraView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The app can’t read groups and their members. Give it the application permissions GroupMember.Read.All and User.Read.All, and grant admin consent.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { groups: [{ id: 'a1', name: 'Alumni (email for life)' }, { id: 'a2', name: 'Alumni Board' }], suggested: 'a1', message: 'The app works. Now pick the group to bring in.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <EntraPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
