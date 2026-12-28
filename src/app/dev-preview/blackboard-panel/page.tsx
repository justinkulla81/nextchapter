import { BlackboardPanel, type BlackboardView } from '@/components/higher-ed/BlackboardPanel'

// Admin > Roster > Blackboard Learn, with sample data, in its states. Set up shows the second step.
const connected = { state: 'connected', host: 'northfield.blackboard.com', appKey: '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b', roleId: 'ALUMNI', roleName: 'Alumni', affiliation: 'ALUM', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: BlackboardView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The integration’s Learn user can’t see users or institution roles. Give its role the entitlements system.user.VIEW and system.institutionrole.VIEW.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect() {
  'use server'
  return { roles: [{ id: 'ALUMNI', name: 'Alumni' }, { id: 'STUDENT', name: 'Student' }, { id: 'FACULTY', name: 'Faculty' }], suggested: 'ALUMNI', message: 'The application works. Now pick the role to bring in.' }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <BlackboardPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
    </main>
  )
}
