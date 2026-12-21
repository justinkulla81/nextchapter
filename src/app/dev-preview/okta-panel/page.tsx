import { OktaPanel, type OktaView } from '@/components/higher-ed/OktaPanel'

// Admin > Roster > Okta groups, with sample data, in its states. Set up shows the second step.
const connected = { state: 'connected', host: 'northfield.okta.com', groupName: 'Alumni', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: OktaView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The API token can’t read groups. Make it as an admin with the Read-Only Administrator role (or Group Administrator for this group).' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { groups: [{ id: '00g1abcdEFGH2345ijkl', name: 'Alumni' }, { id: '00g1abcdEFGH2345ijkm', name: 'Alumni Board' }], suggested: '00g1abcdEFGH2345ijkl', message: 'The token works. Now pick the group to bring in.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <OktaPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
