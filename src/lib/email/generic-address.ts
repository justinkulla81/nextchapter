/**
 * Generic (role) mailboxes: info@, jobs@, hr@ and the like. They reach whoever reads the shared inbox, not a person, so the CRM never
 * keeps one (owner, 2026-11-24) and layoff outreach never emails one. Pure, so both the Prisma extension and the outreach rules use it.
 */
const ROLE_LOCALS = new Set([
  'info', 'information', 'contact', 'contactus', 'hello', 'hi', 'support', 'help', 'admin', 'administrator', 'office', 'team', 'jobs', 'job', 'careers',
  'career', 'hr', 'humanresources', 'recruiting', 'recruitment', 'recruiter', 'talent', 'sales', 'marketing', 'service', 'services', 'webmaster',
  'general', 'inquiries', 'enquiries', 'mail', 'noreply', 'no-reply', 'donotreply', 'reception', 'customerservice', 'feedback', 'press', 'media',
  'billing', 'accounts', 'payroll', 'benefits', 'events', 'news', 'communications', 'rapidresponse', 'workforce', 'employment',
])

export const localPart = (email: string) => email.trim().toLowerCase().split('@')[0] ?? ''
// Shared procurement, grants and compliance inboxes found on RFPs (2026-12-03): "proposals@", "hsdccuproposals@", "oig.hotline@",
// "grantsreform@", "informationsecurityofficer@", "labor.sm.sdvobadmin@". Matched anywhere in the local part, or as one of its words.
const ROLE_FRAGMENTS = /(proposals?|hotline|procurement|purchasing|securityofficer|sdvob|grantsreform|solicitations?)/
const ROLE_WORDS = new Set(['rfp', 'rfps', 'rfq', 'bid', 'bids', 'grants', 'admin', 'contracts', 'compliance', 'helpdesk'])
export const isRoleAddress = (email: string) => {
  const l = localPart(email)
  return ROLE_LOCALS.has(l.replace(/[._-]/g, '')) || ROLE_LOCALS.has(l) || ROLE_FRAGMENTS.test(l) || l.split(/[._-]/).some((w) => ROLE_WORDS.has(w))
}
