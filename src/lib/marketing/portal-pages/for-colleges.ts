import { BOOKING_URL } from '@/lib/booking'
import { COLLEGE_INTEGRATIONS } from '@/lib/marketing/college-integrations'
import { PORTALS } from '@/lib/marketing/portals'
import { pageSeo } from '@/lib/seo/keywords'
import { HIGHER_ED_SHOTS } from './higher-education'
import type { PortalPageDef } from './types'

// /for-colleges/integrations: the systems a college can connect. The four pages for one college office each (engagement,
// outcomes, giving, career services) were merged into /higher-education (owner, 2026-12-30) and their addresses forward there.

const { admin } = HIGHER_ED_SHOTS
const path = '/for-colleges/integrations'

export const INTEGRATIONS: PortalPageDef = {
  seo: { ...pageSeo(path), path, image: { src: admin.src, width: admin.width, height: admin.height, alt: admin.alt } },
  content: {
    analyticsKey: 'college_integrations',
    path,
    headline: 'Your alumni roster, kept current from the systems you already run',
    lead: `NextChapter connects to ${COLLEGE_INTEGRATIONS.length} systems, including Raiser’s Edge NXT, Slate, Salesforce, Ellucian Banner, Workday Student and Canvas. Your roster updates each night.`,
    primary: { label: 'Book a call with the founder', href: BOOKING_URL },
    secondary: { label: 'Claim your college’s page', href: '/higher-education#claim' },
    note: 'Connections come with the Institution plan. On the free workspace, upload a roster file.',
    loginHref: PORTALS.higher_education.loginHref,
    picture: admin,
    pictureNote: 'What your administrator sees. Sample data.',
    sides: {
      title: 'You stay in control of the data',
      items: [
        { title: 'We read, and rarely write', body: 'Nothing goes back to your systems unless you turn it on, and then to Raiser’s Edge NXT or Slate alone.' },
        { title: 'Alumni choose to join', body: 'A sync adds people to your roster. It does not sign anyone up.' },
        { title: 'Your flags carry over', body: 'Do-not-contact flags come with each person, and deceased people are left out where your system marks them.' },
      ],
    },
    steps: [
      { title: 'Your administrator connects', body: 'Set up a login for NextChapter in your system and enter it under Roster. We check it, then store it encrypted.' },
      { title: 'The roster syncs each night', body: 'New and changed people come in, with class year, degree and major where you keep them.' },
      { title: 'Job news goes back, if you want it', body: 'With Raiser’s Edge NXT and Slate, news an alum chose to share can go to their record.' },
    ],
    plansFor: ['higher_education'],
    faq: [
      { q: 'What do you write to our systems?', a: 'Nothing, unless you turn it on for Raiser’s Edge NXT or Slate. Then we send what each alum agreed to share, and a do-not-solicit flag while they are between jobs, never the reason.' },
      { q: 'Our system is not on the list. Can we still connect?', a: 'Yes. Any system that exports a spreadsheet can exchange roster and gift files with us.' },
      { q: 'What do we see about each alum?', a: 'Totals, with small groups held back so no one can be picked out. Job news reaches you from alumni who choose to share it, and from no one else.' },
    ],
    closing: { title: 'Talk through connecting your systems', lead: 'Pick a time for a 30-minute call, or send us a message.', founderLine: true },
    form: { source: 'college-ad-integrations', request: 'Sent from the integrations page for colleges.', button: 'Send message', orgLabel: 'College or university' },
    footerLinks: [{ href: '/higher-education', label: 'Everything for higher education' }],
    jsonLd: {
      serviceName: 'Alumni roster integrations for colleges',
      serviceType: 'CRM and student information system integration',
      audienceType: 'Colleges and universities',
      description: 'Nightly roster sync from Raiser’s Edge NXT, Slate, Ellucian Banner, Colleague, CRM Recruit and CRM Advance, Workday Student, and Anthology Encompass, Reach and Raise, with optional write-back of shared job news.',
      trail: [
        { name: 'For organizations', path: '/for-organizations' },
        { name: 'Higher education', path: '/higher-education' },
        { name: 'Integrations', path },
      ],
    },
  },
}
