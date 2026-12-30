import type { Metadata } from 'next'
import { StructuredData } from '@/components/StructuredData'
import { AboutPage } from '@/components/marketing/AboutPage'
import { FACTS } from '@/lib/seo/facts'
import { organizationJsonLd, personJsonLd } from '@/lib/seo/jsonld'
import { fitDescription } from '@/lib/seo/templates'

const TITLE = 'About: the leading job transition platform'
const DESCRIPTION = `${FACTS.name} is ${FACTS.tagline.charAt(0).toLowerCase()}${FACTS.tagline.slice(1)} Founded by ${FACTS.founder.name}, a serial education technology founder, operator and investor. MIT, Harvard, Carnegie Mellon.`

export const metadata: Metadata = {
  title: TITLE,
  description: fitDescription(DESCRIPTION),
  alternates: { canonical: '/about' },
  openGraph: { title: 'About NextChapter: the leading job transition platform', description: DESCRIPTION, url: 'https://launchyournextchapter.com/about' },
}

const jsonLd = organizationJsonLd({
  founder: personJsonLd(),
  knowsAbout: [
    'AI job search', 'Career transitions', 'Career exploration', 'Career pathways',
    'Education technology', 'EdTech', 'Workforce technology', 'Retraining', 'Reskilling', 'Upskilling',
    'AI skills', 'AI upskilling', 'AI literacy', 'AI skills training', 'Skills gap analysis',
    'Skills-based hiring', 'Skills taxonomy', 'Personalized curriculum', 'Personalized learning paths',
    'Adaptive learning', 'Workforce development', 'WIOA', 'Workforce boards',
    'Rapid response', 'Dislocated workers', 'Outplacement', 'Staffing and recruiting technology', 'Talent marketplace',
    'Career services', 'Lifelong learning', 'Learning and development', 'Employee retention',
    'Credentials and certificates', 'Apprenticeships and earn-and-learn', 'Labor market data',
    'AI and job loss', 'AI displacement', 'Future of work', 'Long-term unemployment',
    'Age-related unemployment', 'Parental and family leave',
  ],
})

export default function Page() {
  return (
    <>
      <StructuredData data={jsonLd} />
      <AboutPage />
    </>
  )
}
