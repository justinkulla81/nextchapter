import { CiteThisReport } from '@/components/reports/CiteThisReport'
import type { Metadata } from 'next'
import Link from 'next/link'
import { StructuredData } from '@/components/StructuredData'
import { PublicSiteHeader, PublicSiteFooter } from '@/components/marketing/PublicSiteChrome'
import { NextStepBox } from '@/components/capture/NextStepBox'
import { EarlyWarningPanels, buildEarlyWarning } from '@/components/reports/EarlyWarningPanels'
import { ReportNextSteps } from '@/components/reports/ReportNextSteps'
import { NewerEditionNotice } from '@/components/reports/NewerEditionNotice'
import { SITE_URL } from '@/lib/reports'
import { AuthorByline } from '@/components/seo/AuthorByline'
import { ShareBar } from '@/components/marketing/ShareBar'
import { organizationRef, personRef } from '@/lib/seo/jsonld'
import { REPORT_CSS } from '@/app/reports/white-collar-employment-report-september-2026/report-styles'
import { REPORT_BODY_HTML } from './report-body'
import { ReportDownloads } from './ReportDownloads'
import { titleMeta } from '@/lib/seo/title'
import { fitDescription } from '@/lib/seo/templates'

const SLUG = 'white-collar-employment-report-november-2026'
const URL = `${SITE_URL}/reports/${SLUG}`
const OG_IMAGE = `${SITE_URL}/reports/white-collar-employment-report-2026-11-og.png`
const CHART_URL = `${SITE_URL}/reports/november-2026-long-search-shares.png`
const PDF_HREF = '/reports/white-collar-employment-report-2026-11.pdf'
const PUBLISHED = '2026-12-04'
const MODIFIED = '2026-12-21'
const EARLY_WARNING_LEAD = buildEarlyWarning('2026-11').lead
const TITLE = 'NextChapter White Collar Employment Report: November 2026'

const FILES = [
  { label: 'Full report (PDF, 28 pages)', note: 'Version 1.0', href: PDF_HREF, type: 'pdf' as const },
  { label: 'Monthly long-spell shares, white-collar and all workers (JSON)', note: 'Exhibit 1, CPS Jan 2025 to Oct 2026', href: '/reports/white-collar-employment-report-2026-11-long-spells-monthly.json', type: 'data' as const },
  { label: 'Parents and the labor force (JSON)', note: 'Mothers and fathers by age of youngest child, 2026 vs 2025', href: '/reports/white-collar-employment-report-2026-11-parents.json', type: 'data' as const },
]

export const metadata: Metadata = {
  title: titleMeta('November 2026 White Collar Employment Report: Hiring Stalled'),
  description: fitDescription(
    'November 2026 NextChapter White Collar Employment Report: payrolls fell 6,000 and unemployment was 4.0%, while 28.7% of unemployed white-collar workers had been out six months or more, up from 23.3%. Data, methods and downloads.',
  ),
  alternates: { canonical: `/reports/${SLUG}` },
  openGraph: {
    type: 'article',
    title: TITLE,
    description: 'Hiring stalled in November, and white-collar job seekers who lose a job are taking longer to get back in. Data, methods and downloads.',
    url: URL,
    siteName: 'NextChapter',
    publishedTime: PUBLISHED,
    authors: ['Justin Kulla'],
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: TITLE }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: 'Hiring stalled in November, and white-collar job seekers who lose a job are taking longer to get back in.', images: [OG_IMAGE] },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Report', headline: TITLE, datePublished: PUBLISHED, dateModified: MODIFIED, url: URL, mainEntityOfPage: URL, image: OG_IMAGE, version: '1.0',
      author: personRef(), publisher: organizationRef(),
      about: ['employment', 'long-term unemployment', 'white-collar labor market', 'artificial intelligence and jobs', 'software engineers'],
      description: 'Monthly report on U.S. employment: the November jobs report, long unemployment spells among white-collar workers, parents returning to work, software engineers, AI in layoffs and hiring, and what to watch next.',
    },
    {
      '@type': 'Dataset',
      name: 'White-collar long-duration unemployment, monthly, January 2025 to October 2026',
      description: 'Share of unemployed workers out of work 27 weeks or more, white-collar and all workers, from Census Current Population Survey microdata, and parents by age of youngest child.',
      url: URL, creator: { '@type': 'Organization', name: 'NextChapter', url: SITE_URL }, datePublished: PUBLISHED,
      license: 'https://creativecommons.org/licenses/by/4.0/', isAccessibleForFree: true,
      keywords: ['long-term unemployment', 'white-collar workers', 'Current Population Survey', 'unemployment duration'],
      distribution: FILES.map((f) => ({ '@type': 'DataDownload', name: f.label, encodingFormat: f.href.endsWith('.json') ? 'application/json' : 'application/pdf', contentUrl: `${SITE_URL}${f.href}` })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Reports', item: `${SITE_URL}/reports` },
        { '@type': 'ListItem', position: 3, name: 'November 2026', item: URL },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        { '@type': 'Question', name: 'What did the November 2026 jobs report show?', acceptedAnswer: { '@type': 'Answer', text: 'Payrolls fell by 6,000 and the unemployment rate was 4.0% (BLS, seasonally adjusted, released December 4, 2026). September was revised to +3,000, so the three months together added about 47,000 jobs a month against 67,000 over the prior year.' } },
        { '@type': 'Question', name: 'What share of unemployed white-collar workers have been out of work six months or more?', acceptedAnswer: { '@type': 'Answer', text: '28.7% in January to September 2026, up from 23.3% in the same months of 2025 (Census CPS microdata, not seasonally adjusted). For all workers the share is 25.9%, up from 22.7%.' } },
        { '@type': 'Question', name: 'Does this show that AI is causing the slowdown?', acceptedAnswer: { '@type': 'Answer', text: 'No. The report measures how fast people move between jobs and which occupations and industries show strain. It does not show that AI caused any hiring, layoff or pay outcome; the AI-related items are listed as things to track.' } },
        { '@type': 'Question', name: 'Are software engineers seeing longer searches?', acceptedAnswer: { '@type': 'Answer', text: '41.9% of unemployed computer and math workers had been out six months or more in January to September 2026, up from 27.2% (about 520 people sampled), while software postings remain large.' } },
      ],
    },
  ],
}

export default function WhiteCollarEmploymentReportNovember2026() {
  return (
    <div className="flex flex-1 flex-col">
      <StructuredData data={jsonLd} />
      <PublicSiteHeader current="reports" />
      <NewerEditionNotice slug={SLUG} month="November 2026" />

      <div className="border-b border-brand/30 bg-brand/5">
        <div className="mx-auto w-full max-w-5xl px-6 py-2.5 text-sm text-navy">
          <span className="font-semibold">About this edition.</span> The report&apos;s Census CPS figures cover January to September 2026, plus October where stated. The early-warning section on new graduates and early-career workers, added December 21, uses the November CPS file.
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: REPORT_CSS }} />
      <div className="ncr" dangerouslySetInnerHTML={{ __html: REPORT_BODY_HTML }} />

      <section id="early-warning" className="scroll-mt-6 border-t border-light-gray bg-white">
        <div className="mx-auto w-full max-w-4xl px-6 py-10">
          <h2 className="text-2xl font-bold tracking-tight text-navy">Early warning: new graduates, early-career and senior white-collar workers</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {EARLY_WARNING_LEAD} Monthly Census CPS figures through November 2026, not seasonally adjusted, shown as three-month averages because single months are noisy.
            Our calculation; no claim that AI caused any change.
          </p>
          <EarlyWarningPanels edition="2026-11" />
        </div>
      </section>

      <section className="border-t border-light-gray bg-white">
        <div className="mx-auto w-full max-w-3xl px-6 py-10">
          <AuthorByline updated={MODIFIED} className="mb-4" />
          <ReportDownloads edition="2026-11" files={FILES} pageUrl={URL} chartUrl={CHART_URL} chartAlt="Share of unemployed out of work 27 weeks or more, white-collar and all workers, three-month average" />
          <div className="mb-6"><NextStepBox audience="seeker" slug="report-november-2026" /></div>
          <div className="mb-6"><ShareBar url={URL} title={TITLE} placement="report_edition" label="Send this report to someone" /></div>
          <CiteThisReport title={TITLE} url={URL} published="December 4, 2026" />
          <p className="text-xs font-semibold uppercase tracking-wider text-brand">About the author</p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <span className="font-semibold text-navy">Justin Kulla</span> is the founder of NextChapter; a former CTO
            and private-equity investor; and a lecturer at Stanford and MIT.{' '}
            <Link href="/authors/justin-kulla" className="text-brand underline underline-offset-4">
              More about Justin
            </Link>
            .
          </p>
        </div>
      </section>

      <ReportNextSteps page="report_edition" />

      <PublicSiteFooter page="reports" cta={false} />
    </div>
  )
}
