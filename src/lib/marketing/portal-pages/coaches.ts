import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /coaches: independent career coaches and coaching practices. This page also carries what /coach-platform used to say
// (the full client view, session notes and directives, your practice name and logo); /coach-platform is a permanent
// redirect to here (next.config.ts). Free for now (owner decision 2026-10-24). Scheduling with Google Calendar is built
// but switched off until the owner sets it up, so it is never advertised as live. Billing is not part of the workspace.

const brief = shot('coach-pre-session-brief', {
  title: 'Pre-session brief',
  alt: 'A pre-session brief for one client with tracked dimensions, a suggested opening question, the last mood check-in and the actions committed to this week.',
  why: 'It is built from what the client shares with you, so you start the session with what the client did and did not do.',
})

export const COACHES: PortalPageDef = {
  seo: {
    ...pageSeo('/coaches'),
    path: '/coaches',
    image: { src: brief.src, width: brief.width, height: brief.height, alt: brief.alt },
  },
  content: {
    analyticsKey: 'coaches',
    path: '/coaches',
    headline: 'Start every session knowing where your client stands',
    lead: 'Invite clients with a code and get a short brief before each session, built from what each client shares. It carries your practice’s name and logo.',
    primary: { label: 'Set up your account', href: '/support/coach/signup' },
    note: 'For independent coaches and coaching practices. Free for now.',
    loginHref: PORTALS.coaches.loginHref,
    picture: brief,
    pictureNote: 'The brief before a session. Sample data.',
    sides: {
      title: 'Before, during and after a session',
      items: [
        { title: 'Before', body: 'See what the client did since last time, how their search is going and a question to open with.' },
        { title: 'During', body: 'Log the session in a minute. Your private notes stay private.' },
        { title: 'After', body: 'The next steps you set show up in the client’s own plan.' },
      ],
    },
    steps: [
      { title: 'Set up your account', body: 'Add your practice name and logo. You do not need an organization.' },
      { title: 'Invite clients with a code', body: 'Each client joins and chooses what to share with you.' },
      { title: 'Prepare and follow up', body: 'Read the brief, log the session and set the next steps.' },
    ],
    plansFor: ['coaches'],
    faq: [
      { q: 'What do I see about a client?', a: 'The plan, applications and progress each client chooses to share.' },
      { q: 'What is in the brief?', a: 'Seven parts of the search, read from the client’s recent activity and your last notes, plus a question to open with, their last mood check-in and what they committed to this week.' },
      { q: 'Can clients see my notes?', a: 'They see the next steps you set. They never see your private notes.' },
      { q: 'Do I bill clients through NextChapter?', a: 'No. You keep billing clients your way.' },
      { q: 'Can clients book sessions through NextChapter?', a: 'Not yet.' },
    ],
    closing: { title: 'Set up your coach workspace', lead: 'Create an account and invite one client. It is free for now.' },
    form: { source: 'coaches', request: 'Sent from the coaches page.', button: 'Send message', audience: 'COACH_RECRUITER', orgLabel: 'Practice (optional)' },
    footerLinks: [{ href: '/coaching', label: 'Coaching for job seekers' }],
    jsonLd: {
      serviceName: 'Client workspace for career coaches',
      serviceType: 'Career coaching workspace',
      audienceType: 'Career coaches',
      description:
        'Invite clients with a code, get a pre-session brief built from what each client shares, and keep session notes and follow-ups in one place.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Coaches', path: '/coaches' },
      ],
    },
  },
}
