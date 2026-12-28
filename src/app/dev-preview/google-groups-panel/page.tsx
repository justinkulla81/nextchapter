import { GoogleGroupsPanel, type GoogleGroupsView } from '@/components/higher-ed/GoogleGroupsPanel'

// Admin > Roster > Google Workspace groups, with sample data, in its states.
const connected = { state: 'connected', serviceAccount: 'nextchapter@northfield-roster.iam.gserviceaccount.com', adminEmail: 'it-admin@northfield.edu', groupKey: 'alumni@northfield.edu', groupName: 'Alumni (email for life)', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: GoogleGroupsView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'Google refused the service account (unauthorized_client). In the Admin console, add its client ID under domain-wide delegation with the three read-only scopes.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { ok: true, message: 'Connected to “Alumni (email for life)”. The first sync runs tonight.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <GoogleGroupsPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
