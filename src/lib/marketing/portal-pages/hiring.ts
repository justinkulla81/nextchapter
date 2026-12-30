import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /talent: the Hiring section of the employer lifecycle (future employees). Posting a role is free today and has a
// real sign-up at /talent/signup. Team seats, analytics and candidate export are the Hiring team plan (plans.ts).

const dashboard = shot('hiring-dashboard', {
  title: 'Hiring dashboard',
  alt: 'A hiring dashboard showing candidates who chose to be seen and matched on what they say they are looking for, with the evidence behind each match and counts of roles and conversations.',
  why: 'Candidates are matched on what each person says they want, across all your active roles, not on a job title search.',
})

export const HIRING: PortalPageDef = {
  seo: {
    ...pageSeo('/talent'),
    path: '/talent',
    image: { src: dashboard.src, width: dashboard.width, height: dashboard.height, alt: dashboard.alt },
  },
  content: {
    analyticsKey: 'talent',
    path: '/talent',
    headline: 'Post a role free. See who fits, and why.',
    lead: 'Candidates who chose to be seen are matched to your role on what they say they want. Each one comes with a short brief that shows the evidence and the gaps.',
    primary: { label: 'Post a role', href: '/talent/signup' },
    note: 'Posting a role and seeing the matches is free.',
    loginHref: PORTALS.hiring.loginHref,
    picture: dashboard,
    pictureNote: 'What your hiring team sees. Sample data.',
    sides: {
      title: 'What you get for each role',
      items: [
        { title: 'People who want the job', body: 'Matched on what each person says they are looking for, not on a job title search.' },
        { title: 'The evidence behind the match', body: 'Work history, work samples and references, each marked with the kind of evidence it is.' },
        { title: 'The gaps, up front', body: 'What is missing for this role, and questions worth asking about it.' },
      ],
    },
    steps: [
      { title: 'Post a role', body: 'Describe the role and where it is.' },
      { title: 'Read the briefs', body: 'See who fits, what backs it up and what is missing.' },
      { title: 'Ask for an introduction', body: 'Name and contact details stay private until the candidate agrees.' },
    ],
    plansFor: ['hiring'],
    faq: [
      { q: 'Is it free to post a role?', a: 'Yes. Posting a role is free, and so is seeing the candidates matched to it.' },
      { q: 'Which candidates do I see?', a: 'Candidates who chose to be seen, matched on what they say they are looking for.' },
      { q: 'When do I see a name and contact details?', a: 'After the candidate agrees to an introduction. Until then they stay private.' },
      { q: 'Can my colleagues review candidates with me?', a: 'Yes, with the Hiring team plan, which adds seats, analytics and export. Send us a message to set it up.' },
    ],
    closing: { title: 'Post your role today', lead: 'Create an account and describe the role.' },
    form: { source: 'talent', request: 'Sent from the hiring page.', button: 'Send message' },
    footerLinks: [
      { href: '/employers', label: 'For employers' },
      { href: '/employees', label: 'Employees' },
      { href: '/outplacement', label: 'Outplacement' },
    ],
    jsonLd: {
      serviceName: 'Hiring on NextChapter',
      serviceType: 'Direct hiring',
      audienceType: 'Employers hiring directly',
      description:
        'Post a role and see candidates who chose to be seen, matched on what they say they are looking for, with an evidence brief for each.',
      trail: [
        { name: 'For employers', path: '/employers' },
        { name: 'Hiring', path: '/talent' },
      ],
    },
  },
}
