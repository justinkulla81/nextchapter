import { SlatePanel, type SlateView } from '@/components/higher-ed/SlatePanel'

// Admin > Roster > Slate, with sample data, in its states. The first two show the setup form open.
const settings = { importRoster: true, importGifts: true, pushOn: true }
const connected = { state: 'connected', host: 'apply.example.edu', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T06:05:00Z', lastError: null, needsReconnect: false, settings } as const
const views: { title: string; view: SlateView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected, all three addresses', view: { ...connected, hasGifts: true, hasImport: true } },
  { title: 'Connected, roster only, last sync failed', view: { ...connected, hasGifts: false, hasImport: false, lastError: 'The roster query is missing column affiliation. Name the query’s exports like the roster file.' } },
  { title: 'Needs reconnect', view: { ...connected, hasGifts: true, hasImport: true, needsReconnect: true } },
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
          <SlatePanel view={v.view} connect={noopSave} save={noopSave} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
