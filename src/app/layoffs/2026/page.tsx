import type { Metadata } from 'next'
import { LayoffYearView } from '@/components/layoffs/LayoffYearView'
import { pageMetadata } from '@/lib/seo/keywords'

export const revalidate = 21600 // 6 hours: was hourly; every regeneration is a billed ISR write

export const metadata: Metadata = pageMetadata('/layoffs/2026')

export default function Layoffs2026Page() {
  return <LayoffYearView year={2026} />
}
