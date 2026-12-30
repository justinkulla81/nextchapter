import { pageSeo } from '@/lib/seo/keywords'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /employers: the public overview of the employer side, by employee lifecycle: Hiring (future employees), Employees
// (current employees) and Outplacement (departing employees). It used to be a permanent redirect to /outplacement.
// /employer-home stays the signed-in front door and stays noindex.
// Not claimed anywhere: a single sign-in across sections, or one person running several sections. Neither is built.

const hiring = shot('hiring-dashboard', {
  title: 'Hiring',
  alt: 'A hiring dashboard showing candidates who chose to be seen and matched on what they say they are looking for.',
  why: 'Hiring is for future employees: candidates are matched on what each person says they want, and name and contact stay private until the candidate agrees.',
})

export const EMPLOYERS: PortalPageDef = {
  seo: {
    ...pageSeo('/employers'),
    path: '/employers',
    image: { src: hiring.src, width: hiring.width, height: hiring.height, alt: hiring.alt },
  },
  content: {
    analyticsKey: 'employers',
    path: '/employers',
    headline: 'Hire well, keep good people and part on good terms',
    lead: 'NextChapter helps employers with the people they want to hire, the people they have and the people who are leaving. Take one, or all three together.',
    primary: { label: 'Post a role, free', href: '/talent/signup' },
    secondary: { label: 'Planning a layoff? Start a pilot', href: '/outplacement#talk' },
    note: 'An outplacement pilot covers up to 10 people at no charge.',
    loginHref: '/employer-home',
    picture: hiring,
    pictureNote: 'The hiring dashboard. Sample data.',
    sides: {
      title: 'Start with the one on your desk',
      items: [
        { title: 'Hiring', body: 'Post a role free and see candidates who chose to be seen, matched on what they say they want.', link: { label: 'See hiring', href: '/talent' } },
        { title: 'Employees', body: 'Help one team prepare for promotions, find internal roles and learn new skills. You see totals by team.', link: { label: 'See employees', href: '/employees' } },
        { title: 'Outplacement', body: 'Give each person leaving coaching, a weekly plan and jobs that fit. Legal gets a record for each seat.', link: { label: 'See outplacement', href: '/outplacement' } },
      ],
    },
    steps: [
      { title: 'Pick one', body: 'Each one has its own page and can be taken on its own.' },
      { title: 'Start small', body: 'Post one role, enroll one team or run a pilot for up to 10 people.' },
      { title: 'Add the rest later', body: 'Take all three under one contract when you are ready.' },
    ],
    plansFor: ['hiring', 'employees', 'outplacement'],
    includeBundle: true,
    faq: [
      { q: 'Do we need all three?', a: 'No. Each can be taken on its own, or all three together under one contract.' },
      { q: 'What do we see about individual people?', a: 'In Hiring, candidates decide who sees what. In Employees, you see totals by team. In Outplacement, you never see anyone’s activity, grade or progress.' },
      { q: 'How do we get started?', a: 'Post a role to start Hiring. For Employees and Outplacement, send us a message below and we will set it up with you.' },
      { q: 'Where do we log in?', a: 'Hiring: https://launchyournextchapter.com/talent/login. Employees and Outplacement: https://launchyournextchapter.com/employer/login.' },
    ],
    closing: { title: 'Post your role today', lead: 'Posting is free. Working on something else? Send us a message and we will reply by email.' },
    form: { source: 'employers', request: 'Sent from the employers page.', button: 'Send message' },
    jsonLd: {
      serviceName: 'NextChapter for employers',
      serviceType: 'Employer hiring, development and outplacement services',
      audienceType: 'Employers',
      description:
        'Hiring for future employees, Employees for current ones, and Outplacement for people who are leaving.',
      trail: [{ name: 'For employers', path: '/employers' }],
    },
  },
}
