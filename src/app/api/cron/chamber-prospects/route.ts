import { NextRequest, NextResponse } from 'next/server'
import { refreshChamberProspects } from '@/lib/chambers/refresh'
import { findChamberContacts } from '@/lib/chambers/contacts'
import { captureServerEvent } from '@/lib/posthog/server'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 800

/**
 * Weekly (bundle-gov-jobs-2, Wednesday 04:37 UTC, which has the room): the national chamber of commerce prospect list (src/lib/chambers/refresh.ts). Reads the IRS file
 * when the last read is 28+ days old, relinks every chamber to its metro, economic development orgs and CRM organization,
 * and rescores it. Then finds a named contact at the top 200 chambers not yet searched (src/lib/chambers/contacts.ts),
 * within the owner's 200-lookup Hunter budget, which is a total for all runs: a second run spends nothing already spent.
 * Emails no one. ?irs=1 forces the IRS read; ?contacts=0 skips the contact step.
 */
export const GET = withCronRun('chamber-prospects', async (request: NextRequest) => {
  const started = Date.now()
  const sp = request.nextUrl.searchParams
  try {
    const refresh = await refreshChamberProspects({ forceIrs: sp.get('irs') === '1' })
    // The contact step gets what is left of the run, and none when the IRS read took most of it (the next run does it).
    const contacts = sp.get('contacts') === '0' || Date.now() - started > 300_000 ? null : await findChamberContacts({ deadline: started + 480_000 })
    captureServerEvent('system', 'chamber_prospects_refreshed', {
      ms: Date.now() - started, prospects: refresh.prospects, irsRead: refresh.irsRead, combined: refresh.combined, linked: refresh.linked,
      standalone: refresh.standalone, hunterCalls: contacts?.hunterCalls ?? 0, deliverable: contacts?.deliverable ?? 0, risky: contacts?.risky ?? 0,
    })
    return NextResponse.json({ ok: true, ms: Date.now() - started, refresh, contacts })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}, { recordResult: true })
