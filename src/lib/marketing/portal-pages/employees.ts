import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /employees (new): the Employees section of the employer lifecycle, current employees: retention (promotion and raise
// preparation, internal roles, team reporting) and learning and development (your own courses, an AI skills view).
// Job retraining is declared in src/lib/employer/sections.ts but not built, so the page says it is not available yet.
// Everything the employer sees is a count by team, never a person. Set up with our team: no self-serve sign-up.

const retention = shot('employees-retention', {
  title: 'Retention view',
  alt: 'A retention view showing how many people joined, who is building a promotion plan, who finished review preparation, outcomes shared by employees and internal roles with how many raised a hand.',
  why: 'It shows counts, not names, so you see whether people are using their plans and moving into internal roles without seeing who.',
})

export const EMPLOYEES: PortalPageDef = {
  seo: {
    ...pageSeo('/employees'),
    path: '/employees',
    image: { src: retention.src, width: retention.width, height: retention.height, alt: retention.alt },
  },
  content: {
    analyticsKey: 'employees',
    path: '/employees',
    headline: 'Keep good people by helping them grow',
    lead: 'Each person gets help preparing for a promotion or raise, a view of your internal roles and a skills plan that starts with your courses. You see totals by team, never one person.',
    primary: { label: 'Start with one team', href: '#talk' },
    note: 'We set it up with you.',
    loginHref: PORTALS.employees.loginHref,
    picture: retention,
    pictureNote: 'What your HR team sees. Sample data.',
    sides: {
      title: 'Good for your people and for you',
      items: [
        { title: 'Your people', body: 'A plan for the next promotion or raise, a way to raise a hand for internal roles, and skills for the job they have and the one after it.' },
        { title: 'Your HR team', body: 'Who is taking part and how it is going, in totals by team. Small groups are held back so nobody can be picked out.' },
        { title: 'Your learning team', body: 'Your own courses at the top of each plan, and a view of which skills are missing by team.' },
      ],
    },
    steps: [
      { title: 'Pick a team', body: 'Tell us where to start. We set up your courses and internal roles with you.' },
      { title: 'Invite your people', body: 'Add them one at a time or upload a list. Each person chooses to join.' },
      { title: 'Follow the totals', body: 'See participation, skills and outcomes by team.' },
    ],
    plansFor: ['employees'],
    faq: [
      { q: 'Can we see what one employee does?', a: 'No. You see totals by team, and they wait until enough people have joined so no one can be picked out. Promotions and raises count the people who chose to share them.' },
      { q: 'Does every employee have to join?', a: 'No. Each person gets an invitation at their work email and chooses.' },
      { q: 'Can we use our own courses?', a: 'Yes. Each person’s skills plan starts with the courses you cover.' },
      { q: 'Do you offer job retraining?', a: 'Not yet. Today you get promotion and raise preparation, internal roles, and learning and development.' },
      { q: 'Can we add hiring and outplacement?', a: 'Yes. Take each on its own, or all three under one contract.' },
    ],
    closing: { title: 'Start with one team', lead: 'Tell us who you are. We reply by email to set up a call.' },
    form: { source: 'employees', request: 'Asked to start Employees with one team. (This form has no message box.)', button: 'Start with one team' },
    footerLinks: [
      { href: '/employers', label: 'For employers' },
      { href: '/talent', label: 'Hiring' },
      { href: '/outplacement', label: 'Outplacement' },
      { href: '/ai-training', label: 'AI training for your people' },
    ],
    jsonLd: {
      serviceName: 'Employee development and retention',
      serviceType: 'Employee development and retention',
      audienceType: 'Employers',
      description:
        'Retention and learning and development for current employees: promotion and raise preparation, internal roles and a skills plan, reported as counts by team.',
      trail: [
        { name: 'For employers', path: '/employers' },
        { name: 'Employees', path: '/employees' },
      ],
    },
  },
}
