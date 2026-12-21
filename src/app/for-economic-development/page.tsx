import type { Metadata } from 'next'
import { BuyerPageView } from '@/components/marketing/BuyerPageView'
import { EDO_PAGE } from '@/lib/marketing/chamber-edo-pages'
import { pageMetadata } from '@/lib/seo/keywords'

// Static copy, no database read: 0 GB a day. /economic-development is the directory of organizations; this is the page for them.
export const metadata: Metadata = pageMetadata('/for-economic-development')

export default function ForEconomicDevelopmentPage() {
  return <BuyerPageView c={EDO_PAGE} />
}
