import type { LeadEmailContent } from './content'

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL || 'https://launchyournextchapter.com'

/**
 * The owner's copy of a lead email. The lead's own copy carries links signed for the lead (the open pixel, the job links that
 * count a click for the lead's address, the account button that opens the lead's account). The owner's copy used to be a BCC of
 * that same message, so the owner's reads and clicks were counted as the lead's (opens read ~90%) and the account button opened
 * the lead's account. This copy has plain links only: jobs open the job page, everything else opens the site. Nothing in it is
 * tracked or tied to the lead.
 */
export function adminPreviewContent(content: LeadEmailContent): LeadEmailContent {
  const site = appUrl()
  const jobPage = (url: string) => {
    const id = /[?&]job=([a-z0-9]+)/i.exec(url)?.[1] ?? /\/jobs\/([a-z0-9]+)/i.exec(url)?.[1]
    return id ? `${site}/jobs/${id}` : `${site}/jobs`
  }
  return {
    ...content,
    jobs: content.jobs?.map((j) => ({ ...j, url: jobPage(j.url) })),
    choices: content.choices?.map((c) => ({ ...c, url: site })),
    feature: content.feature ? { ...content.feature, url: site } : undefined,
  }
}

/** The subject line of the owner's copy: who it went to, so the owner can tell copies apart. */
export const adminCopySubject = (subject: string, to: string) => `[Copy, sent to ${to}] ${subject}`
