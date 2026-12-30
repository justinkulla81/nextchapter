import type { Metadata } from 'next'
import { StructuredData } from '@/components/StructuredData'
import { HowItWorks } from '@/components/marketing/HowItWorks'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { pageH1, pageMetadata } from '@/lib/seo/keywords'

export const metadata: Metadata = pageMetadata('/how-it-works')

export default function HowItWorksPage() {
  return (
    <>
      <StructuredData data={breadcrumbJsonLd([{ name: 'How it works', path: '/how-it-works' }])} />
      <HowItWorks title={pageH1('/how-it-works', 'How NextChapter works')} />
    </>
  )
}
