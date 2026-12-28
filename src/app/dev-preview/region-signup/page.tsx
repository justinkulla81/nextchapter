// Preview of the region board's one sign-up and the "Know someone who'd move back?" share link, every state, with no database. Open
// http://localhost:3000/dev-preview/region-signup. The forms' action is a stand-in that only echoes, so nothing is saved.

import { RegionSignupForm } from '@/components/regions/RegionSignupForm'
import { ShareRegionLink } from '@/components/regions/ShareRegionLink'
import { boardRoleLabel } from '@/lib/regions/board-roles'
import { regionBySlug } from '@/lib/regions/regions'
import type { RegionSignupState } from '@/lib/regions/region-signup-actions'

export const dynamic = 'force-dynamic'

async function echo(prev: RegionSignupState): Promise<RegionSignupState> {
  'use server'
  return prev
}

export default function RegionSignupPreview() {
  const region = regionBySlug('louisville-ky')!
  const base = { region: region.slug, regionName: region.name, orgName: region.orgName, roles: (region.rolePicks ?? []).map((r) => ({ key: r, label: boardRoleLabel(r) })), action: echo }
  const states: { title: string; state?: RegionSignupState; jobId?: string; search?: { query: string; label: string } }[] = [
    { title: 'Board, empty' },
    { title: 'Board with a search', search: { query: 'county=21111&industry=logistics', label: 'Jefferson · Logistics and distribution' } },
    { title: 'Error, answers kept', state: { error: 'Enter a valid email address, like name@example.com.', email: 'pat@', homeState: 'OH', role: 'other', title: 'Quality chemist', followUp: true } },
    { title: 'Job page', jobId: 'cjob123456' },
    { title: 'Done: new', state: { saved: true, email: 'pat@example.com', confirmEmailed: true } },
    { title: 'Done: job saved too', state: { saved: true, email: 'pat@example.com', confirmEmailed: true, jobSaved: true }, jobId: 'cjob123456' },
    { title: 'Done: already has an account', state: { saved: true, email: 'pat@example.com', existingAccount: true } },
    { title: 'Done: already signed up', state: { saved: true, email: 'pat@example.com', returning: true } },
  ]
  return (
    <main className="mx-auto max-w-3xl space-y-10 bg-off-white p-8">
      {states.map((s) => (
        <section key={s.title}>
          <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{s.title}</h2>
          <RegionSignupForm {...base} initialState={s.state} jobId={s.jobId} search={s.search} />
        </section>
      ))}
      <section>
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Share link: profile, 3 friends joined</h2>
        <ShareRegionLink region={region.slug} regionName={region.name} tag="abcdefghijkl" friends={3} placement="preview" />
      </section>
      <section>
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Share link: job page, no friends yet</h2>
        <ShareRegionLink region={region.slug} regionName={region.name} tag={null} jobId="cjob123456" job={{ title: 'Manufacturing Engineer', company: 'Derby Manufacturing' }} friends={0} placement="preview" />
      </section>
    </main>
  )
}
