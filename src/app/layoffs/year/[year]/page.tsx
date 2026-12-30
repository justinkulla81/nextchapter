import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { LayoffYearView } from '@/components/layoffs/LayoffYearView'
import { MONTH_MIN_NOTICES, getYearNotices } from '@/lib/layoffs/monthly'
import { forYear, layoffYearPath, parseLayoffYear } from '@/lib/layoffs/year'
import { SITE_URL } from '@/lib/seo/facts'
import { pageSeo } from '@/lib/seo/keywords'
import { titleMeta } from '@/lib/seo/title'

// /layoffs/2027 and every later year, through the rewrite in next.config.ts. /layoffs/2026 has its own folder.
export const revalidate = 21600 // 6 hours, as /layoffs/2026
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

type Props = { params: Promise<{ year: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = parseLayoffYear((await params).year)
  if (!year) return { title: 'Year not found', robots: { index: false, follow: true } }
  const seo = pageSeo('/layoffs/2026')
  const title = forYear(seo.title, year)
  const description = forYear(seo.description, year)
  const path = layoffYearPath(year)
  return {
    title: titleMeta(title),
    description,
    alternates: { canonical: path },
    // Offered to search engines once there is something on it, the same bar as a month's page.
    robots: { index: (await getYearNotices(year)).length >= MONTH_MIN_NOTICES, follow: true },
    openGraph: { type: 'website', siteName: 'NextChapter', locale: 'en_US', title, description, url: `${SITE_URL}${path}` },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function LayoffYearPage({ params }: Props) {
  const year = parseLayoffYear((await params).year)
  if (!year) notFound()
  return <LayoffYearView year={year} />
}
