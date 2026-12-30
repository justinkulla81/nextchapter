import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { EmbedCard } from '@/components/embed/EmbedCard'
import { MonthBars } from '@/components/layoffs/MonthBars'
import { getMonths, getYearNotices } from '@/lib/layoffs/monthly'
import { headlineLayoffYear, layoffYearPath, yearIsOver } from '@/lib/layoffs/year'
import { stateFromSlug, stateName } from '@/lib/seo/states'

export const revalidate = 21600 // 6 hours: was hourly; every regeneration is a billed ISR write
export const metadata: Metadata = { robots: { index: false, follow: true } }

// Embeddable widget: WARN layoffs by month for the year, nationally (`us`) or for one state. /data/embed has the snippet.
export default async function EmbedLayoffChart({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params
  const year = headlineLayoffYear()
  const code = state === 'us' ? null : stateFromSlug(state)
  if (state !== 'us' && !code) notFound()
  const where = code ? stateName(code) : 'United States'
  const notices = (await getYearNotices(year)).filter((x) => !code || x.state === code)
  const months = await getMonths(year, notices)
  const workers = notices.reduce((s, x) => s + (x.workers ?? 0), 0)
  const title = `${where} layoffs by month, ${year}`
  return (
    <EmbedCard title={title} href={code ? `/layoffs/${state}` : layoffYearPath(year)} linkLabel={code ? `All ${where} layoff notices` : `Layoffs ${year}: every notice, month by month`} note={`Workers named in layoff notices filed with state labor departments, by notice date.${yearIsOver(year) ? '' : ' The latest month is partial.'}`}>
      <p style={{ margin: '0 0 8px' }}>
        {notices.length.toLocaleString('en-US')} notices{yearIsOver(year) ? '' : ' so far'} in {year}{workers ? `, naming ${workers.toLocaleString('en-US')} workers` : ''}.
      </p>
      <MonthBars months={months} label={title} year={year} />
    </EmbedCard>
  )
}
