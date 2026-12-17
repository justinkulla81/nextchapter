import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { StructuredData } from '@/components/StructuredData'
import { pageH1, pageMetadata } from '@/lib/seo/keywords'
import Link from 'next/link'
import type { Metadata } from 'next'
import { Card, CardContent } from '@/components/ui/card'
import { GUIDE_LANDING_CONTENT } from '@/lib/constants/guide-landing-content'
import { PublicSiteHeader } from '@/components/marketing/PublicSiteChrome'
import { PullTop } from '@/components/capture/PullCta'
import { Squiggle } from '@/components/ui/squiggle'

export const metadata: Metadata = pageMetadata('/resources')

export default function ResourcesIndexPage() {
  return (
    <div className="flex flex-1 flex-col">
      <StructuredData data={breadcrumbJsonLd([{ name: 'Resources', path: '/resources' }])} />
      <PublicSiteHeader />

      <main className="mx-auto w-full max-w-5xl px-6 py-16">
        <h1 className="text-3xl font-bold tracking-tight text-navy">{pageH1('/resources', 'Resources')}</h1>
        <Squiggle className="mt-2" />
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Guides for every stage of a job search — from your first 72 hours to your first 90 days in
          a new role.
        </p>
        <PullTop name="Resources" path="/resources" />

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GUIDE_LANDING_CONTENT.map((content) => (
            <Link prefetch={false} key={content.slug} href={`/resources/${content.slug}`} className="block">
              <Card className="h-full transition-colors hover:border-brand">
                <CardContent className="pt-6">
                  <h2 className="font-semibold">{content.title}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {content.metaDescription}
                  </p>
                  <span className="mt-4 inline-block text-sm font-medium text-brand">Read more →</span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>

        <div className="mt-16 border-t border-border pt-6 text-sm text-muted-foreground">
          <Link href="/" className="underline underline-offset-4">
            ← NextChapter home
          </Link>
        </div>
      </main>
    </div>
  )
}
