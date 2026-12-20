import { ConstantContactPanel, type ConstantContactView } from '@/components/higher-ed/ConstantContactPanel'

// Admin > Roster > Constant Contact, with sample data, in its states. "Choose the list" shows the second step.
const redirectUri = 'https://launchyournextchapter.com/api/auth/constant-contact/callback'
const connected = { state: 'connected', redirectUri, clientId: '1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d', listName: 'Northfield Alumni', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: ConstantContactView; notice?: string }[] = [
  { title: 'Not connected', view: { state: 'disconnected', redirectUri } },
  { title: 'Saved, waiting for the sign-in', view: { state: 'pending', redirectUri, clientId: connected.clientId } },
  { title: 'Signed in, no list yet', view: { ...connected, listName: null, lastSyncAt: null }, notice: 'connected' },
  { title: 'Connected', view: connected },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { error: 'Sample only.' }
}
async function sampleLists() {
  'use server'
  return { lists: [{ id: '6f3c1a2e-8b4d-4e9f-a1c2-3d4e5f6a7b8c', name: 'Northfield Alumni (18,432)' }, { id: '6f3c1a2e-8b4d-4e9f-a1c2-3d4e5f6a7b8d', name: 'General Interest (2,210)' }], suggested: '6f3c1a2e-8b4d-4e9f-a1c2-3d4e5f6a7b8c' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <ConstantContactPanel view={v.view} notice={v.notice ?? null} connect={sampleConnect} chooseList={sampleLists} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
