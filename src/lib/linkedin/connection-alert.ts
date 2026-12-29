import 'server-only'
import { prisma } from '@/lib/prisma'
import { createResend } from '@/lib/email/resend-client'
import { emailDocument, escapeHtml } from '@/lib/help/email-layout'
import { captureServerEvent } from '@/lib/posthog/server'

/**
 * Emails the owner when the company-page posting connection is missing or about to lapse, at most once a week.
 * LinkedIn gives no refresh token, so the page has to be reconnected by hand every 60 days. Until 2026-12-29 the
 * only signal was a PostHog event: autopost failed as "not connected" 1,301 times from 2026-11-04 with nobody told,
 * while ~60 filing-backed layoff drafts went stale. The last send is held in one BoardFigure row.
 */
const KEY = 'linkedin-connection-alert'
const EVERY_MS = 7 * 86_400_000
const ADMIN_TO = process.env.HELP_FORWARD_TO || process.env.CONTACT_FORWARD_TO || 'justin@launchyournextchapter.com'
const SUPPORT = 'support@launchyournextchapter.com'
export const LINKEDIN_CONNECT_PAGE = 'https://admin.launchyournextchapter.com/support/admin/linkedin-drafts'

/** The alert's wording: pure, for tests. `daysLeft` undefined means no live page connection. */
export function connectionAlertText(daysLeft: number | undefined): { subject: string; line: string } {
  return daysLeft === undefined
    ? { subject: 'LinkedIn posting is off: reconnect the company page', line: 'NextChapter is not connected to its LinkedIn company page, so no layoff posts are going out.' }
    : { subject: `LinkedIn posting stops in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}: reconnect the company page`, line: `The LinkedIn company page connection lapses in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} (LinkedIn makes us reconnect every 60 days).` }
}

export async function alertLinkedInConnection(daysLeft: number | undefined, now = new Date()): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false
  const last = await prisma.boardFigure.findUnique({ where: { key: KEY }, select: { computedAt: true } })
  if (last && now.getTime() - last.computedAt.getTime() < EVERY_MS) return false
  const { subject, line } = connectionAlertText(daysLeft)
  const html = emailDocument({
    preheader: line,
    label: 'LinkedIn',
    footer: 'Sent at most once a week while the connection is missing or about to lapse.',
    bodyHtml: `
      <p style="margin:0 0 10px;font-size:18px;font-weight:700;line-height:1.3">${escapeHtml(subject)}</p>
      <p style="margin:0 0 14px;font-size:14px">${escapeHtml(line)}</p>
      <p style="margin:0 0 14px;font-size:14px">Open <a href="${LINKEDIN_CONNECT_PAGE}">the LinkedIn drafts page</a>, click "Connect LinkedIn" and sign in as an admin of the NextChapter company page. It takes about a minute.</p>`,
  })
  const text = `${line}\n\nOpen ${LINKEDIN_CONNECT_PAGE}, click "Connect LinkedIn" and sign in as an admin of the NextChapter company page.`
  const { error } = await createResend(process.env.RESEND_API_KEY, 'admin').emails.send({ from: `NextChapter Support <${SUPPORT}>`, to: ADMIN_TO, subject, html, text })
  if (error) return false
  await prisma.boardFigure.upsert({ where: { key: KEY }, create: { key: KEY, payload: { daysLeft: daysLeft ?? null }, computedAt: now }, update: { payload: { daysLeft: daysLeft ?? null }, computedAt: now } })
  captureServerEvent('cron', 'linkedin_connection_alert_sent', { daysLeft: daysLeft ?? null })
  return true
}
