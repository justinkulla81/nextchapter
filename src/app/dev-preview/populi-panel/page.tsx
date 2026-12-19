import { PopuliPanel, type PopuliView } from '@/components/higher-ed/PopuliPanel'

// Admin > Roster > Populi, with sample data, in its states.
const connected = { state: 'connected', host: 'samplecollege.populiweb.com', tagName: 'Alumni', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: PopuliView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'Populi is limiting requests right now. The next sync tries again.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect(_prev: unknown, formData: FormData) {
  'use server'
  if (formData.get('tagId')) return { ok: true, message: 'Sample only.' }
  const tags = ['Alumni', 'Board member', 'Donor', 'Graduate students', 'Summer Intensive'].map((name, i) => ({ id: String(440000 + i), name }))
  return { message: 'Connected. Now pick the tag of the people to bring in.', tags, suggested: tags[0].id }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <PopuliPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
