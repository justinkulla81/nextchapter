import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCandidatesLookingForYourRoles } from '@/lib/talent/candidate-discovery'
import { candidateDisplayName } from '@/lib/talent/candidate-identity'
import { sendMarketDigestEmployerEmail } from '@/lib/email/send-market-digest-employer'
import { recordDigestSend, getDigestNuggets, markItemsSent } from '@/lib/admin/digest-composer'
import { withCronRun } from '@/lib/cron/run'
import { employerDigestItems, markDigestSent } from '@/lib/get-noticed/server'
import { digestList } from '@/lib/get-noticed/rules'
import { captureServerEvent } from '@/lib/posthog/server'
import { isFirstDigestOfMonth } from '@/lib/workforce/relocation-network'
import { markMoverSectionsSent, moverMonthReader, moverSectionsForEmployer, sendMonthlyMoverReports, type MoverSection } from '@/lib/workforce/mover-report-auto'
import { isValueReportDay, type ValueSection } from '@/lib/workforce/member-value-report'
import { VIA_DIGEST, markValueSectionsSent, valueReportReader, valueSectionsForEmployer } from '@/lib/workforce/member-value-report-server'

const MAX_MATCH_LINES = 3

export const GET = withCronRun('market-digest-employers', async () => {
  const employers = await prisma.employerProfile.findMany({
    where: { isSampleData: false, marketDigestOptedOut: false },
    select: { id: true, userId: true, companyName: true, contactName: true },
  })

  const nugget = (await getDigestNuggets('EMPLOYER', 1))[0] ?? null

  // The month's first digest carries last month's mover-interest counts (src/lib/workforce/mover-report-auto.ts).
  const now = new Date()
  const monthly = isFirstDigestOfMonth(now)
  const reader = moverMonthReader(now)
  // The first digest of January, April, July and October carries last quarter's member value report (member-value-report.ts).
  const quarterly = isValueReportDay(now)
  const valueReader = quarterly ? valueReportReader(now) : null

  let sentCount = 0
  for (const employer of employers) {
    try {
      // Same "candidates looking for your roles" match used on the Talent
      // dashboard home — real people who opted in and match what this
      // employer is hiring for, not an external job-market count that says
      // nothing about who's actually available to them. Only Candidate+
      // members are returned (the only gate), so none are locked teasers.
      const matches = await getCandidatesLookingForYourRoles(employer.id, MAX_MATCH_LINES)
      const matchLines = matches.map((m) => ({
        displayName: candidateDisplayName(m.candidate, false),
        roleTitle: m.roleTitle,
        matchLabel: m.match.label,
        locked: false,
      }))

      // Get noticed (src/lib/get-noticed/): people from a member organization's board who applied in this employer's own system and
      // flagged it. They ride on this weekly email (no email of their own), so an employer hears at most once a week.
      const flagged = await employerDigestItems(employer.id)
      const { shown, more } = digestList(flagged.items)

      const movers: MoverSection[] = monthly ? await moverSectionsForEmployer(employer.id, now, reader).catch(() => []) : []

      const value: ValueSection[] = valueReader ? await valueSectionsForEmployer(employer, valueReader).catch(() => []) : []

      if (matchLines.length === 0 && !nugget && shown.length === 0 && movers.length === 0 && value.length === 0) continue

      const result = await sendMarketDigestEmployerEmail(employer, matchLines, nugget, shown.length ? { items: shown, more, trackerUrl: flagged.trackerUrl } : null, movers, value)
      if (result.sent) {
        sentCount += 1
        if (result.moversIncluded) await markMoverSectionsSent(movers, result.to)
        if (result.valueIncluded) await markValueSectionsSent(value, result.to, VIA_DIGEST)
        if (result.flaggedIncluded && shown.length) {
          await markDigestSent(shown.map((f) => f.id))
          captureServerEvent('cron', 'employer_flag_digest_sent', { employerProfileId: employer.id, flagIds: shown.map((f) => f.id), count: shown.length, more })
        }
      }
    } catch (error) {
      console.error('Employer market digest failed for employer', employer.id, error)
    }
  }

  if (sentCount > 0) {
    await recordDigestSend('employer', sentCount, nugget ? [nugget.id] : [])
    if (nugget) await markItemsSent([nugget.id], 'EMPLOYER')
  }

  // Member companies the digest did not reach get the same counts in one plain monthly email (mailing rules apply).
  const moverEmails = monthly ? await sendMonthlyMoverReports(now, reader, valueReader).catch((e) => { console.error('Monthly mover reports failed', e); return { sent: 0, skipped: 0 } }) : null

  return NextResponse.json({ checked: employers.length, sent: sentCount, moverEmails })
})
