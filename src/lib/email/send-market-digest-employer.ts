import 'server-only'
import { createResend } from '@/lib/email/resend-client'
import { createAdminClient } from '@/lib/supabase/admin'
import MarketDigestEmployerEmail from '@/emails/market-digest-employer'
import { digestClickUrl } from '@/lib/email/digest-click-url'
import { audienceUnsubscribeUrl } from '@/lib/email/signed-links'
import { prisma } from '@/lib/prisma'
import type { EmployerDigestItem } from '@/lib/get-noticed/server'
import type { MoverSection } from '@/lib/workforce/mover-report-auto'
import type { ValueSection } from '@/lib/workforce/member-value-report'

export async function sendMarketDigestEmployerEmail(
  employer: { id: string; userId: string; companyName: string; contactName: string | null },
  matchLines: { displayName: string; roleTitle: string; matchLabel: string; locked: boolean }[],
  nugget: { id: string; title: string | null; url: string; summary: string | null } | null,
  /** Get noticed: flagged applicants for this week (src/lib/get-noticed/). Left out for an address on MailingSuppression. */
  flagged: { items: EmployerDigestItem[]; more: number; trackerUrl: string | null } | null = null,
  /** The month's first digest: last month's mover-interest counts per member company (src/lib/workforce/mover-report-auto.ts). */
  movers: MoverSection[] = [],
  /** The quarter's first digest: the member value report (src/lib/workforce/member-value-report-server.ts), already checked against the mailing rules. */
  value: ValueSection[] = []
) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set — skipping employer market digest email.')
    return { sent: false as const }
  }

  const admin = createAdminClient()
  const { data: userData } = await admin.auth.admin.getUserById(employer.userId)
  const email = userData.user?.email
  if (!email) return { sent: false as const }
  // Mailing rule: a bounced or complaining address gets no flagged applicants; an email that would carry only them is not sent.
  const suppressed = flagged || movers.length || value.length ? !!(await prisma.mailingSuppression.findUnique({ where: { email: email.toLowerCase() }, select: { email: true } }).catch(() => null)) : false
  const flaggedIncluded = !!flagged?.items.length && !suppressed
  const moversIncluded = movers.length > 0 && !suppressed
  const valueIncluded = value.length > 0 && !suppressed
  if (!flaggedIncluded && !moversIncluded && !valueIncluded && !matchLines.length && !nugget) return { sent: false as const }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const portalUrl = `${appUrl}/talent/dashboard`
  const unsubscribeUrl = audienceUnsubscribeUrl(appUrl, 'employer', employer.id)

  const resend = createResend(process.env.RESEND_API_KEY)
  const { error } = await resend.emails.send({
    from: 'NextChapter <support@launchyournextchapter.com>',
    replyTo: 'support@launchyournextchapter.com',
    to: email,
    subject: flaggedIncluded
      ? `${flagged!.items.length} ${flagged!.items.length === 1 ? 'person' : 'people'} from the board applied in your system`
      : valueIncluded
        ? `What your ${value[0].orgName} membership brought you, ${value[0].quarterLabel}`
        : 'Your hiring market update',
    react: MarketDigestEmployerEmail({
      contactName: employer.contactName,
      companyName: employer.companyName,
      matchLines,
      nuggetTitle: nugget?.title ?? null,
      nuggetUrl: nugget ? digestClickUrl('employer', employer.id, nugget.id) : null,
      nuggetSummary: nugget?.summary ?? null,
      portalUrl,
      unsubscribeUrl,
      flagged: flaggedIncluded
        ? {
            items: flagged!.items.map((f) => ({ name: f.name, jobTitle: f.jobTitle, appliedOn: f.appliedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), dossierUrl: f.dossierUrl })),
            more: flagged!.more,
            trackerUrl: flagged!.trackerUrl,
          }
        : null,
      movers: moversIncluded
        ? movers.map((m) => ({
            orgName: m.orgName,
            areaLabel: m.areaLabel,
            monthLabel: m.monthLabel,
            companyName: m.row.name,
            people: m.row.people.text,
            opened: m.row.opened.text,
            saved: m.row.saved.text,
            applied: m.row.applied.text,
            markets: m.row.markets.map((k) => ({ name: k.name, text: k.cell.text })),
            hireCheck: m.hireCheck ?? null,
          }))
        : [],
      value: valueIncluded ? value : [],
    }),
  })

  if (error) {
    console.error('Failed to send employer market digest email:', error)
    return { sent: false as const }
  }

  return { sent: true as const, flaggedIncluded, moversIncluded, valueIncluded, to: email.toLowerCase() }
}
