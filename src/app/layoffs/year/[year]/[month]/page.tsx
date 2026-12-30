import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { LayoffMonthView, layoffMonthMetadata } from '@/components/layoffs/LayoffMonthView'
import { parseLayoffYear } from '@/lib/layoffs/year'

// /layoffs/2027/january and so on, through the rewrite in next.config.ts.
export const revalidate = 21600 // 6 hours, as /layoffs/2026/<month>
export const dynamicParams = true
export function generateStaticParams() {
  return []
}

type Props = { params: Promise<{ year: string; month: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { year, month } = await params
  const y = parseLayoffYear(year)
  if (!y) return { title: 'Month not found', robots: { index: false, follow: true } }
  return layoffMonthMetadata(y, month)
}

export default async function LayoffMonthPage({ params }: Props) {
  const { year, month } = await params
  const y = parseLayoffYear(year)
  if (!y) notFound()
  return <LayoffMonthView year={y} month={month} />
}
