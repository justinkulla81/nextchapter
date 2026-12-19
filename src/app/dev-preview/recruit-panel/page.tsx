import { RecruitPanel, type RecruitView } from '@/components/higher-ed/RecruitPanel'

// Admin > Roster > Ellucian CRM Recruit and CRM Advance, with sample data, in their states.
const connected = { state: 'connected', auth: 'ADFS', envUrl: 'https://samplecollege.example.edu', adfsHost: 'adfs4produs01.elluciancloud.com', tenantId: null, clientId: '00000000-0000-0000-0000-000000000001', viewTable: 'opportunity', viewName: 'Deposited for Fall 2027', affiliation: 'STUDENT', connectedBy: 'pat.lee@example.edu', connectedAt: '2026-12-18T15:20:00Z', lastSyncAt: '2026-12-19T09:02:00Z', lastError: null, needsReconnect: false } as const
const views: { title: string; view: RecruitView }[] = [
  { title: 'Not connected', view: { state: 'disconnected' } },
  { title: 'Connected', view: connected },
  { title: 'Connected, last sync failed', view: { ...connected, lastError: 'The view has no email (emailaddress1) column. Add it to the view in Dynamics.' } },
  { title: 'Needs reconnect', view: { ...connected, needsReconnect: true } },
]

async function noop(): Promise<{ error?: string; message?: string }> {
  'use server'
  return { message: 'Sample only.' }
}
async function sampleConnect(_prev: unknown, formData: FormData) {
  'use server'
  if (formData.get('viewId')) return { ok: true, message: 'Sample only.' }
  return {
    message: 'Signed in. Now pick the view of the people to bring in.',
    views: ['Applications: Admitted Fall 2027', 'Applications: Deposited for Fall 2027', 'Applications: Open applications', 'Contacts: Active Contacts', 'Contacts: Inquiries this cycle'].map((name, i) => ({ id: `opportunity:00000000-0000-0000-0000-00000000000${i}`, name })),
  }
}

export default function Page() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-8">
      {views.map((v) => (
        <section key={v.title} className="space-y-2">
          <h2 className="text-base font-semibold">{v.title}</h2>
          <RecruitPanel view={v.view} connect={sampleConnect} syncNow={noop} disconnect={noop} />
        </section>
      ))}
      <section className="space-y-2">
        <h2 className="text-base font-semibold">CRM Advance, not connected</h2>
        <RecruitPanel product="ADVANCE" view={{ state: 'disconnected' }} connect={sampleConnect} syncNow={noop} disconnect={noop} />
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">CRM Advance, connected</h2>
        <RecruitPanel product="ADVANCE" view={{ ...connected, envUrl: 'https://advance.example.edu', viewTable: 'contact', viewName: 'Alumni with email', affiliation: 'ALUM' }} connect={sampleConnect} syncNow={noop} disconnect={noop} />
      </section>
    </main>
  )
}
