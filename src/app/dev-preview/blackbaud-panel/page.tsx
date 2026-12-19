import { BlackbaudPanel, type BlackbaudView } from '@/components/higher-ed/BlackbaudPanel'

// Admin > Roster > Raiser's Edge NXT, with sample data, in its three states.
const settings = { importRoster: true, importGifts: true, pushOn: true, noteType: 'Career update', solicitCode: 'Do not solicit' }
const views: { title: string; view: BlackbaudView; notice?: string }[] = [
  { title: 'Not connected', view: { state: 'disconnected', appId: '3f2c9a10-0000-4b8e-9d1a-sample', startHref: '#' } },
  {
    title: 'Connected',
    notice: 'connected',
    view: { state: 'connected', startHref: '#', environment: 'Example College Advancement', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T06:05:00Z', lastError: null, needsReconnect: false, settings, noteTypes: ['Career update', 'General', 'Contact report', 'Stewardship', 'Event'], solicitCodes: ['Do not solicit', 'Do not phone', 'Do not mail', 'No annual fund ask'], codesError: null },
  },
  {
    title: 'Needs reconnect',
    view: { state: 'connected', startHref: '#', environment: 'Example College Advancement', connectedBy: 'pat.lee@example.edu', connectedAt: '2025-12-18T15:20:00Z', lastSyncAt: '2026-11-30T06:05:00Z', lastError: 'Raiser’s Edge needs to be reconnected: the connection was turned off or ran out.', needsReconnect: true, settings, noteTypes: [], solicitCodes: [], codesError: 'Reconnect Raiser’s Edge to load its note types.' },
  },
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
          <BlackbaudPanel view={v.view} notice={v.notice ?? null} save={noopSave} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
