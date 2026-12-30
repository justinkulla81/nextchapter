import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { WORKFORCE_SHOTS } from './workforce'
import type { PortalPageDef } from './types'

// /for-rapid-response: the landing page for the Rapid Response, workforce board and economic development campaign
// (plan: https://claude.ai/artifact/Kfkrfw9ikGK43ab2o6P2pQ). One headline, one action: build a demo for the visitor's own
// region at https://launchyournextchapter.com/demo/workforce. The live layoff counts and the personal line (an emailed
// contact's organization, the state an ad names, or a location guess) are put in by the page, because a ReactNode does
// not belong in this file. It claims only what exists: the layoff seats and sign-up page, local jobs ranked at the top,
// opt-in outcome counts with small groups held back, and courses from outside providers. A custom course built for a
// region is described as scoped with the customer, never as something finished.

const [layoffs] = WORKFORCE_SHOTS
const DEMO = '/demo/workforce?from=rapid-response'

export const RAPID_RESPONSE: PortalPageDef = {
  seo: {
    ...pageSeo('/for-rapid-response'),
    path: '/for-rapid-response',
    image: { src: layoffs.src, width: layoffs.width, height: layoffs.height, alt: layoffs.alt },
  },
  content: {
    analyticsKey: 'rapid_response',
    path: '/for-rapid-response',
    headline: 'When a layoff hits your region, send the workers one link',
    lead: 'Each worker gets job search tools, local jobs at the top and a course for each AI skill they are missing. You see how many signed up and how many stayed in your region, never who.',
    primary: { label: 'See a demo for your region', href: DEMO },
    secondary: { label: 'Claim your free workspace', href: '/government-workforce#claim' },
    note: 'The demo takes about a minute. We ask for a work email so the demo is yours.',
    loginHref: PORTALS.workforce.loginHref,
    picture: layoffs,
    pictureNote: 'Layoffs and the seats given out for each. Sample data.',
    sides: {
      title: 'What each side gets',
      items: [
        { title: 'Laid-off workers', body: 'One page to sign up on, then local jobs, career support and the skills nearby employers ask for.' },
        { title: 'Your response team', body: 'A link to hand out the day a layoff is announced. There is no limit on how many workers join.' },
        { title: 'Your region', body: 'How many found work and how many stayed, from workers who choose to share it.' },
      ],
    },
    steps: [
      { title: 'Set up the layoff', body: 'Add the employer and get a sign-up page to share.' },
      { title: 'Share one link', body: 'Workers sign up themselves and start with jobs near them.' },
      { title: 'Follow the totals', body: 'See sign-ups, new jobs and who stayed. Small groups are held back.' },
    ],
    plansFor: ['workforce'],
    faq: [
      { q: 'What do the workers pay?', a: 'Nothing for the core job search tools. The Alumni plan and coaching are optional.' },
      { q: 'Can you report how many workers stayed in our region?', a: 'Yes, for workers who choose to share their outcome. Any group smaller than 5 is held back.' },
      { q: 'Does this replace our system of record?', a: 'No. NextChapter does not match wage records or produce PIRL files for federal reporting.' },
      { q: 'What do workers get for AI skills?', a: 'A library of courses from outside providers and live counts of the AI-skill jobs open now, at https://launchyournextchapter.com/ai-skills. A course built for your region is scoped with you.' },
    ],
    closing: { title: 'See it with your own region’s layoffs', lead: 'Build a demo in about a minute, or send us a message and we will set up 15 minutes.', founderLine: true },
    form: { source: 'rapid-response', request: 'Sent from the layoff response page.', button: 'Send message', orgLabel: 'Organization' },
    footerLinks: [
      { href: '/rapid-response', label: 'Rapid Response by state' },
      { href: '/layoffs', label: 'Layoff tracker' },
      { href: '/ai-skills', label: 'AI skills in the job market' },
      { href: '/government-workforce', label: 'Workforce workspace' },
    ],
    jsonLd: {
      serviceName: 'Layoff response for workforce boards and Rapid Response teams',
      serviceType: 'Job transition platform for laid-off workers',
      audienceType: 'Workforce boards, Rapid Response teams and economic development organizations',
      description:
        'One sign-up page for the workers in a layoff: local jobs ranked at the top, career support and AI skills, with counts of who stayed in the region.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Layoff response', path: '/for-rapid-response' },
      ],
    },
  },
}
