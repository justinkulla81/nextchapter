import { pageSeo } from '@/lib/seo/keywords'
import type { PortalSeo } from '@/lib/marketing/portal-seo'

// /for-organizations: the hub. Three groups of links, one line each, to the page for each kind of organization, and every log in at the
// bottom (names and log ins come from src/lib/marketing/portals.ts). It promises nothing that is not true for every one of them.

export const HUB_PATH = '/for-organizations'

export const HUB_SEO: PortalSeo = {
  ...pageSeo('/for-organizations'),
  path: HUB_PATH,
}

export interface HubGroup {
  title: string
  links: { href: string; label: string; body: string }[]
}

export const HUB_GROUPS: HubGroup[] = [
  {
    title: 'Employers',
    links: [
      { href: '/talent', label: 'Hiring', body: 'Post a role free and see who fits, and why.' },
      { href: '/employees', label: 'Employees', body: 'Help the people you have grow and stay.' },
      { href: '/outplacement', label: 'Outplacement', body: 'Help the people you let go find their next job.' },
    ],
  },
  {
    title: 'Colleges and communities',
    links: [
      { href: '/higher-education', label: 'Colleges and universities', body: 'Career help for alumni and students, for life.' },
      { href: '/government-workforce', label: 'Workforce boards', body: 'A free workspace for the job seekers in your region.' },
      { href: '/for-economic-development', label: 'Economic development', body: 'Bring talent to your region and count it.' },
      { href: '/for-economic-development#chambers', label: 'Chambers of commerce', body: 'A job board your members will use.' },
      { href: '/nonprofits', label: 'Non-profits', body: 'A free workspace for the people you serve.' },
    ],
  },
  {
    title: 'Recruiters and coaches',
    links: [
      { href: '/recruiters', label: 'Recruiters', body: 'A free résumé page and candidate CRM for your firm.' },
      { href: '/coaches', label: 'Coaches', body: 'A brief before every session.' },
    ],
  },
]

export const HUB_COPY = {
  headline: 'Career support for the people you hire, serve or let go',
  lead: 'NextChapter gives employers, colleges, workforce organizations, recruiters and coaches their own workspace for helping people find their next job.',
  primary: { label: 'Find your page', href: '#portals' },
  groupsTitle: 'Who are you?',
  loginTitle: 'Log in',
  contactTitle: 'Not sure which one fits?',
  contactLead: 'Tell us what you are trying to do and we will point you to the right one.',
  form: { source: 'organizations', request: 'Sent from the page for organizations.', button: 'Send message', orgLabel: 'Organization' },
  trail: [{ name: 'For organizations', path: HUB_PATH }],
  jsonLdDescription: 'Workspaces for colleges, workforce organizations, employers, recruiters and coaches, each with its own page, plans and log in.',
}
