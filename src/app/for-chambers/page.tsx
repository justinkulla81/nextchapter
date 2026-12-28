import type { Metadata } from 'next'
import { BuyerPageView } from '@/components/marketing/BuyerPageView'
import { CHAMBERS_PAGE } from '@/lib/marketing/chamber-edo-pages'
import { pageMetadata } from '@/lib/seo/keywords'

// Static copy, no database read: 0 GB a day.
export const metadata: Metadata = pageMetadata('/for-chambers')

export default function ForChambersPage() {
  return <BuyerPageView c={CHAMBERS_PAGE} />
}
