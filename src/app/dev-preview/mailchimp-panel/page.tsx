import { MailchimpPanel, type MailchimpView } from '@/components/higher-ed/MailchimpPanel'

// Admin > Roster > Mailchimp, with sample data, in its states. Set up shows the second step.
const connected = { state: 'connected', dataCenter: 'us6', listName: 'Northfield Alumni', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: MailchimpView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'Mailchimp could not be reached.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { audiences: [{ id: 'a1b2c3d4e5', name: 'Northfield Alumni (18,432)' }, { id: 'a1b2c3d4e6', name: 'Parents (2,210)' }], suggested: 'a1b2c3d4e5', message: 'The key works. Now pick the audience to bring in.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <MailchimpPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
