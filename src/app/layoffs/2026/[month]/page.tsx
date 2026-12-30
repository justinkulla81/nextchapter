import type { Metadata } from 'next'
import { LayoffMonthView, layoffMonthMetadata } from '@/components/layoffs/LayoffMonthView'

export const revalidate = 21600 // 6 hours: was hourly; every regeneration is a billed ISR write
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

type Props = { params: Promise<{ month: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return layoffMonthMetadata(2026, (await params).month)
}

export default async function MonthLayoffsPage({ params }: Props) {
  return <LayoffMonthView year={2026} month={(await params).month} />
}
