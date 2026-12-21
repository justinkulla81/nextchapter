import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { captureServerEvent } from '@/lib/posthog/server'
import { orgAppUrl } from '@/lib/org-hosts'
import { orgHostKindOf } from '@/lib/higher-ed/workspaces'
import { postToOrgFeed, type OrgFeedNotice } from './org-feed-hook'
import type { OrgBudgetNoticeKind } from './org-pool'
import { resetDateLabel } from './user-budget'

// The organization's AI budget notices: 80% of the base, 100%, the move to the lighter model, each overage block, and the
// pause at the hard stop. Each goes to the NextChapter owner, the organization's admins (email) and the organization's feed.
// The caller (user-scope.ts) sends each at most once per organization per month (once per block number). Best effort: a
// failed notice never blocks or refuses a call.

const OWNER_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const SUPPORT = 'support@launchyournextchapter.com'
const OWNER_REPORT_URL = 'https://launchyournextchapter.com/support/admin/ai-spend'

export interface OrgBudgetNotice {
  kind: OrgBudgetNoticeKind
  orgId: string
  month: string
  spentUsd: number
  baseUsd: number
  /** Overage blocks: the block that started. */
  block?: number
  approvedBlocks?: number
  /** The move to the lighter model. */
  fromModel?: string
  toModel?: string
}

const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`

/** The words of each notice, for the org's admins and the feed. Plain, with what happens next. */
export function noticeText(n: OrgBudgetNotice, orgName: string, now = new Date()): { subject: string; body: string } {
  const reset = resetDateLabel(now)
  switch (n.kind) {
    case 'ai_budget_80':
      return {
        subject: `${orgName} has used 80% of this month's AI budget`,
        body: `Your members have used ${money(n.spentUsd)} of the ${money(n.baseUsd)} AI budget included this month. At 100%, AI help moves to a lighter model unless you allow overage on the Budget and usage page. It resets on ${reset}.`,
      }
    case 'ai_budget_100':
      return {
        subject: `${orgName} has used this month's included AI budget`,
        body: `Your members have used the ${money(n.baseUsd)} AI budget included this month. ${n.approvedBlocks ? `Your approved overage (${n.approvedBlocks} block${n.approvedBlocks === 1 ? '' : 's'}) is now in use.` : 'AI help now uses a lighter model, so every feature keeps working.'} It resets on ${reset}.`,
      }
    case 'ai_overage_block':
      return {
        subject: `${orgName} started overage block ${n.block} of ${n.approvedBlocks}`,
        body: `Your members' AI help has started overage block ${n.block} of the ${n.approvedBlocks} you approved this month. It is billed as agreed. After the last block, AI help uses a lighter model until ${reset}.`,
      }
    case 'ai_downshifted':
      return {
        subject: `${orgName}'s AI help is using the lighter model`,
        body: `Your members' AI help is using the lighter AI model until ${reset}. Every feature keeps working. To keep the full model, allow overage on the Budget and usage page.`,
      }
    case 'ai_budget_paused':
      return {
        subject: `${orgName}'s AI help is paused until ${reset}`,
        body: `Your members' AI help has reached this month's limit and is paused until ${reset}. Everything else on the site works: matches, saved work, jobs and reports.`,
      }
  }
}

async function orgAdmins(orgId: string): Promise<string[]> {
  const rows = await prisma.institutionUser.findMany({
    where: { institutionId: orgId, role: 'INSTITUTION_ADMIN', unitId: null, revokedAt: null, acceptedAt: { not: null }, isSampleData: false },
    select: { invitedEmail: true },
    take: 20,
  })
  return [...new Set(rows.map((r) => r.invitedEmail.trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))]
}

export async function notifyOrgBudget(n: OrgBudgetNotice): Promise<void> {
  if (n.kind === 'ai_overage_block') captureServerEvent('server-ai', 'ai_overage_block_started', { orgId: n.orgId, month: n.month, block: n.block })
  else if (n.kind === 'ai_downshifted') captureServerEvent('server-ai', 'ai_downshifted', { orgId: n.orgId, month: n.month, fromModel: n.fromModel, toModel: n.toModel })
  else captureServerEvent('server-ai', n.kind === 'ai_budget_paused' ? 'ai_org_budget_paused' : n.kind === 'ai_budget_80' ? 'ai_org_budget_80' : 'ai_org_budget_100', { orgId: n.orgId, month: n.month, spentUsd: n.spentUsd })
  try {
    const org = await prisma.institution.findUnique({ where: { id: n.orgId }, select: { name: true, slug: true, orgType: true, isDemo: true } })
    if (!org) return
    const { subject, body } = noticeText(n, org.name)
    const pageUrl = orgAppUrl(org.slug, orgHostKindOf(org.orgType), '/admin/ai-budget')
    const feed: OrgFeedNotice = {
      kind: n.kind,
      title: subject,
      body,
      priority: n.kind === 'ai_budget_80' ? 'info' : 'action',
      href: pageUrl,
      data: { month: n.month, spentUsd: n.spentUsd, ...(n.block ? { block: n.block } : {}) },
    }
    // The feed write runs beside the emails (it loads the feed module on first use) and never holds them up or throws.
    const posted = postToOrgFeed(n.orgId, feed)
    const resend = createResend(process.env.RESEND_API_KEY, 'admin')
    const send = async (to: string | string[], text: string, link: string) => {
      const html = emailDocument({ preheader: subject, label: 'AI budget', bodyHtml: `<p>${escapeHtml(text)}</p><p><a href="${link}">Open Budget and usage</a></p>` })
      const { error } = await resend.emails.send({ from: `NextChapter Support <${SUPPORT}>`, to, subject, html, text: `${text}\n\n${link}` })
      if (error) console.error('AI budget email failed:', error)
    }
    await send(OWNER_TO, `${body}\n\n(${org.name}, ${n.month}: ${money(n.spentUsd)} used of a ${money(n.baseUsd)} base.)`, OWNER_REPORT_URL)
    // A demo organization's admins are not emailed; the owner and the feed still are.
    if (!org.isDemo) {
      const admins = await orgAdmins(n.orgId)
      if (admins.length) await send(admins, body, pageUrl)
    }
    await posted
  } catch (error) {
    console.error('AI budget notice failed:', error)
  }
}
