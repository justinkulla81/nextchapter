import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { captureServerEvent } from '@/lib/posthog/server'
import type { OrgBudgetNoticeKind } from './org-pool'
import { resetDateLabel } from './user-budget'

// The organization AI budget notices: 80% of the base, 100%, the move to the lighter model, and the pause at the hard stop.
// Internal only (owner decision 2026-12-21): each goes to NextChapter's own admins by email, never to the organization's
// admins or its feed. Organizations never see the budget. The caller (user-scope.ts) sends each at most once per
// organization per month. Best effort: a failed notice never blocks or refuses a call.

const OWNER_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const SUPPORT = 'support@launchyournextchapter.com'
const OWNER_REPORT_URL = 'https://launchyournextchapter.com/support/admin/ai-spend'

export interface OrgBudgetNotice {
  kind: OrgBudgetNoticeKind
  orgId: string
  month: string
  spentUsd: number
  baseUsd: number
  /** The move to the lighter model. */
  fromModel?: string
  toModel?: string
}

const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`

/** The words of each notice, for NextChapter's admins. Plain, with what happens next. */
export function noticeText(n: OrgBudgetNotice, orgName: string, now = new Date()): { subject: string; body: string } {
  const reset = resetDateLabel(now)
  switch (n.kind) {
    case 'ai_budget_80':
      return {
        subject: `${orgName} has used 80% of this month's AI budget`,
        body: `${orgName}'s members have used ${money(n.spentUsd)} of the ${money(n.baseUsd)} AI budget this month. At 100%, their AI help moves to a lighter model. To raise the budget, set it on the AI spend page. It resets on ${reset}.`,
      }
    case 'ai_budget_100':
      return {
        subject: `${orgName} has used this month's AI budget`,
        body: `${orgName}'s members have used the ${money(n.baseUsd)} AI budget this month. Their AI help now uses a lighter model, so every feature keeps working. It resets on ${reset}.`,
      }
    case 'ai_downshifted':
      return {
        subject: `${orgName}'s AI help is using the lighter model`,
        body: `${orgName}'s members' AI help is using the lighter AI model until ${reset}. Every feature keeps working.${n.fromModel && n.toModel ? ` (${n.fromModel} to ${n.toModel}.)` : ''}`,
      }
    case 'ai_budget_paused':
      return {
        subject: `${orgName}'s AI help is paused until ${reset}`,
        body: `${orgName}'s members' AI help has reached this month's hard stop and is paused until ${reset}. Everything else on the site works for them: matches, saved work, jobs and reports.`,
      }
  }
}

export async function notifyOrgBudget(n: OrgBudgetNotice): Promise<void> {
  if (n.kind === 'ai_downshifted') captureServerEvent('server-ai', 'ai_downshifted', { orgId: n.orgId, month: n.month, fromModel: n.fromModel, toModel: n.toModel })
  else captureServerEvent('server-ai', n.kind === 'ai_budget_paused' ? 'ai_org_budget_paused' : n.kind === 'ai_budget_80' ? 'ai_org_budget_80' : 'ai_org_budget_100', { orgId: n.orgId, month: n.month, spentUsd: n.spentUsd })
  try {
    const org = await prisma.institution.findUnique({ where: { id: n.orgId }, select: { name: true } })
    if (!org) return
    const { subject, body } = noticeText(n, org.name)
    const text = `${body}\n\n(${org.name}, ${n.month}: ${money(n.spentUsd)} used of a ${money(n.baseUsd)} base.)`
    const html = emailDocument({ preheader: subject, label: 'AI budget', bodyHtml: `<p>${escapeHtml(text)}</p><p><a href="${OWNER_REPORT_URL}">Open AI spend</a></p>` })
    const resend = createResend(process.env.RESEND_API_KEY, 'admin')
    const { error } = await resend.emails.send({ from: `NextChapter Support <${SUPPORT}>`, to: OWNER_TO, subject, html, text: `${text}\n\n${OWNER_REPORT_URL}` })
    if (error) console.error('AI budget email failed:', error)
  } catch (error) {
    console.error('AI budget notice failed:', error)
  }
}
