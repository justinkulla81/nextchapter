import { BrightspacePanel, type BrightspaceView } from '@/components/higher-ed/BrightspacePanel'

// Admin > Roster > Brightspace, with sample data, in its states.
const redirectUri = 'https://launchyournextchapter.com/api/auth/brightspace/callback'
const saved = { redirectUri, host: 'northfield.brightspace.com', clientId: '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b', roleName: 'Student', affiliation: 'STUDENT' } as const
const connected = { ...saved, state: 'connected', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: BrightspaceView; notice?: string }[] = [
  { title: 'Not connected', view: { state: 'disconnected', redirectUri } },
  { title: 'App saved, waiting for the sign-in (came back with the wrong scopes)', view: { ...saved, state: 'pending' }, notice: 'scope' },
  { title: 'Connected (just back from Brightspace)', view: connected, notice: 'connected' },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { error: 'Sample only: this would open Brightspace.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <BrightspacePanel view={v.view} notice={v.notice ?? null} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
