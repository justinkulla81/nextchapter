import { EllucianPanel, type EllucianView } from '@/components/higher-ed/EllucianPanel'

// Admin > Roster > Ellucian, with sample data, in its states.
const connected = { state: 'connected', region: 'US', system: 'BANNER', personFilter: '1a2b3c4d-0000-1111-2222-333344445555', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T06:05:00Z', lastFullSyncAt: null, lastError: null, needsReconnect: false, settings: { includeStudents: false, includeGifts: false }, phase: 'credentials' } as const
const views: { title: string; view: EllucianView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected (Banner), first pass reading degrees', view: connected },
  { title: 'Connected (Colleague), last sync failed', view: { ...connected, system: 'COLLEAGUE', personFilter: null, lastFullSyncAt: '2026-12-19T06:05:00Z', phase: 'persons', lastError: 'The Ethos application isn’t allowed to read academic-disciplines. In Ethos Integration, grant it Read on academic-disciplines.' } },
  { title: 'Connected (Colleague), reading Colleague Advancement gifts', view: { ...connected, system: 'COLLEAGUE', personFilter: null, settings: { includeStudents: false, includeGifts: true }, phase: 'gifts' } },
  { title: 'Connected (Banner), Banner Advancement gifts on but not served by Ethos', view: { ...connected, settings: { includeStudents: false, includeGifts: true }, phase: 'persons', lastFullSyncAt: '2026-12-19T06:05:00Z', lastError: 'Gifts: The Ethos application isn’t allowed to read contributions. In Ethos Integration, grant it Read on contributions. Until it does, export gifts from your advancement system and upload them under Gifts on this page.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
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
          <EllucianPanel view={v.view} connect={noopSave} save={noopSave} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
