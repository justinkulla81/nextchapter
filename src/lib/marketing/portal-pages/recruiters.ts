import { pageSeo } from '@/lib/seo/keywords'
import { PORTALS } from '@/lib/marketing/portals'
import { shot } from '@/lib/marketing/screenshots'
import type { PortalPageDef } from './types'

// /recruiters: search firms, agencies and in-house recruiters. Facts here follow the code, not the earlier page:
//  - references: the Dossier target is three (src/lib/scoring/dossier-targets.ts); each search row shows how many are on
//    file and how many are open to a hiring-manager call, so the page states no fixed count of its own.
//  - ATS export: src/lib/recruiter/ats-export.ts builds a structured file in each system's field names for Greenhouse,
//    Lever and Bullhorn. It is not a live connection and not one click into the ATS, and the page says so.
// Free for now (owner decision 2026-10-24).
// Rewritten 2026-11-14 around the recruiter pilot (docs/recruiter-pilot-plan.md): the free branded résumé page and CRM lead; candidate search
// and packets follow. Not claimed here until it is on: the Monday digest (TALENT_DIGEST_ENABLED).

const inbound = shot('recruiter-inbound-page', {
  title: 'Your résumé page',
  alt: 'A “Send your résumé” page in a firm’s logo and colors, with a box to drop a résumé and a button to send it to the firm.',
  why: 'Candidates send their résumé to your page, and each one gets a free NextChapter profile, so you get the résumé and they get a plan.',
})
const candidates = shot('recruiter-candidates', {
  title: 'Every candidate, sorted',
  alt: 'A list of candidates sent to a firm’s page, each with a stage, a next-step date, a Fit or In your niche tag, the reason for the tag and the recruiter it went to.',
  why: 'Each résumé is read and tagged against your specialties and open searches, and a next step turns orange on the day it is due.',
})

export const RECRUITERS: PortalPageDef = {
  seo: {
    ...pageSeo('/recruiters'),
    path: '/recruiters',
    image: { src: inbound.src, width: inbound.width, height: inbound.height, alt: inbound.alt },
  },
  content: {
    analyticsKey: 'recruiters',
    path: '/recruiters',
    headline: 'A free résumé page and candidate CRM for your firm',
    lead: 'Candidates send their résumé to a page in your logo. We read and sort each one, and you track everyone in one list.',
    primary: { label: 'Get your free page', href: '/recruiters/signup' },
    note: 'For search firms, agencies and in-house recruiters. Free for now.',
    loginHref: PORTALS.recruiters.loginHref,
    picture: candidates,
    pictureNote: 'What a recruiter sees. Sample data.',
    sides: {
      title: 'What you get',
      items: [
        { title: 'Every résumé read and sorted', body: 'Each one is marked as a fit, in your niche or outside your focus, and sent to the right recruiter.' },
        { title: 'A next step for everyone', body: 'Give each person a stage, a note and a date. The date turns orange when it is due.' },
        { title: 'Where people stand', body: 'Candidates can share their search status and where they land, so you do not have to chase them.' },
      ],
    },
    steps: [
      { title: 'Create your account', body: 'Add your logo and colors. Your page goes live once we have verified your firm, usually within one business day.' },
      { title: 'Link your page', body: 'Put it on your website and in your rejection emails, or forward résumés to your firm’s address.' },
      { title: 'Work your list', body: 'Sort, assign and follow up. Replies are drafted in your name and go out after you approve them.' },
    ],
    plansFor: ['recruiters'],
    faq: [
      { q: 'What does the candidate get?', a: 'A confirmation that your firm has their résumé, and a free NextChapter profile with a search plan. They choose what to share with you.' },
      { q: 'What can I see about a candidate?', a: 'Their résumé and the details read from it. If they choose to share it, you also see whether they are searching, interviewing or placed, and where they started. They can change this at any time.' },
      { q: 'Does it connect to our ATS?', a: 'New résumés can be sent to your ATS, CRM or Zapier by webhook. You can also download a file ready to import into Greenhouse, Lever or Bullhorn. It is not a live two-way connection.' },
      { q: 'Can I also search for candidates?', a: 'Yes. Search candidates who chose to be found and ask for an introduction. Each candidate decides.' },
    ],
    closing: { title: 'Put your page on your site', lead: 'Create an account and add your logo. It is free for now.' },
    form: { source: 'recruiters', request: 'Sent from the recruiters page.', button: 'Send message', audience: 'COACH_RECRUITER', orgLabel: 'Firm (optional)' },
    jsonLd: {
      serviceName: 'Free résumé page and candidate CRM for recruiters',
      serviceType: 'Recruiting workspace',
      audienceType: 'Recruiters and search firms',
      description:
        'A branded résumé page for your firm, a free candidate CRM with stages, notes and next steps, and candidate status shared by choice.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Recruiters', path: '/recruiters' },
      ],
    },
  },
}
