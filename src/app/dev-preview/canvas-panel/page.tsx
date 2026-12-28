import { CanvasPanel, type CanvasView } from '@/components/higher-ed/CanvasPanel'

// Admin > Roster > Canvas, with sample data, in its states.
const redirectUri = 'https://launchyournextchapter.com/api/auth/canvas/callback'
const connected = { state: 'connected', redirectUri, host: 'northfield.instructure.com', clientId: '10000000000123', canvasUser: 'Pat Lee', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: CanvasView; notice?: string }[] = [
  { title: 'Not connected', view: { state: 'disconnected', redirectUri } },
  { title: 'Key saved, waiting for the sign-in (came back from Canvas as a non-admin)', view: { state: 'pending', redirectUri, host: 'northfield.instructure.com', clientId: '10000000000123' }, notice: 'not_admin' },
  { title: 'Connected (just back from Canvas)', view: connected, notice: 'connected' },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'Canvas is limiting how fast we can read. The sync tries again tonight.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { error: 'Sample only: this would open Canvas.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <CanvasPanel view={v.view} notice={v.notice ?? null} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
