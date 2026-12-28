import { NextRequest, NextResponse } from 'next/server'
import { irsReadDue, refreshChamberProspects } from '@/lib/chambers/refresh'
import { findChamberContacts } from '@/lib/chambers/contacts'
import { enrichChambers } from '@/lib/chambers/sites'
import { captureServerEvent } from '@/lib/posthog/server'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 800

/**
 * Weekly (its own slot, Thursday 05:13 UTC): the national chamber of commerce prospect list.
 *  1. Reads what the score needs from outside (src/lib/chambers/sites.ts): Form 990 websites and DBA names, federal grants
 *     (USAspending), and each chamber's own website (a few pages, monthly per chamber, robots.txt obeyed), oldest first, until a
 *     deadline: about 7 minutes, 2 when the monthly IRS read is due. A run picks up where the last stopped.
 *  2. Reads the IRS file when the last read is 28+ days old, relinks every chamber to its metro, economic development orgs and
 *     CRM organization, and rescores it (src/lib/chambers/refresh.ts).
 *  3. Finds a named contact at the top 200 chambers not yet searched (src/lib/chambers/contacts.ts), within the owner's
 *     200-lookup Hunter budget in total. A manual run (Run now, ops-cron) makes no new Hunter lookup.
 * Emails no one. ?irs=1 forces the IRS read; ?contacts=0 skips the contact step; ?sites=0 skips step 1.
 */
export const GET = withCronRun('chamber-prospects', async (request: NextRequest) => {
  const started = Date.now()
  const sp = request.nextUrl.searchParams
  try {
    const forceIrs = sp.get('irs') === '1'
    const irsDue = forceIrs || (await irsReadDue())
    const enrich = sp.get('sites') === '0' ? null : await enrichChambers({ deadline: started + (irsDue ? 120_000 : 420_000) })
    const refresh = await refreshChamberProspects({ forceIrs })
    // The contact step gets what is left of the run, and none when the reads took most of it (the next run does it).
    const contacts = sp.get('contacts') === '0' || Date.now() - started > 600_000 ? null
      : await findChamberContacts({ deadline: started + 720_000, allowHunter: sp.get('trigger') !== 'manual' })
    captureServerEvent('system', 'chamber_prospects_refreshed', {
      ms: Date.now() - started, prospects: refresh.prospects, irsRead: refresh.irsRead, combined: refresh.combined, linked: refresh.linked,
      standalone: refresh.standalone, hunterCalls: contacts?.hunterCalls ?? 0, deliverable: contacts?.deliverable ?? 0, risky: contacts?.risky ?? 0,
      sitesRead: enrich?.sites.read ?? 0, sitesBlocked: (enrich?.sites.blocked ?? 0) + (enrich?.sites.robots ?? 0), sitePages: enrich?.sites.pages ?? 0,
      form990Read: enrich?.form990.read ?? 0, awardsMatched: enrich?.awards.matched ?? 0, rfpContactsFiled: enrich?.sites.rfpContactsFiled ?? 0,
    })
    return NextResponse.json({ ok: true, ms: Date.now() - started, enrich, refresh, contacts })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}, { recordResult: true })
