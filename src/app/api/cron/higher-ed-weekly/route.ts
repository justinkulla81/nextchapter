import { NextResponse } from 'next/server'
import { sendWeeklyDigests } from '@/lib/higher-ed/inbox'
import { sendPeerAlerts } from '@/lib/workforce/peer-alerts'
import { captureServerEvent } from '@/lib/posthog/server'
import { withCronRun } from '@/lib/cron/run'

export const maxDuration = 120

// Monday morning: one email per college office with what's waiting for it, and each workforce organization's peer alert
// (what is new at the metros it compares with, and grants posted that week).
export const GET = withCronRun('higher-ed-weekly', async () => {
  const result = await sendWeeklyDigests()
  captureServerEvent('cron', 'he_weekly_digest_sent', result)
  const peers = await sendPeerAlerts().catch((e) => { console.error('[higher-ed-weekly] peer alerts', e); return { emails: 0, orgs: 0, checked: 0 } })
  captureServerEvent('cron', 'workforce_peer_alerts_sent', peers)
  return NextResponse.json({ ok: true, ...result, peerAlerts: peers })
})
