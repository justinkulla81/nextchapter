import { WorkdayPanel, type WorkdayView } from '@/components/higher-ed/WorkdayPanel'

// Admin > Roster > Workday Student, with sample data, in its states.
const connected = { state: 'connected', host: 'wd5-services1.myworkday.com', tenant: 'example_university', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T06:05:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: WorkdayView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The report is missing column external_id. In Workday, set each field’s XML alias to the roster file’s names.' } },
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
          <WorkdayPanel view={v.view} connect={noopSave} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
