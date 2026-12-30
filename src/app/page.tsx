import { NewHome } from '@/components/home/NewHome'
import { StructuredData } from '@/components/StructuredData'
import { canonicalWithFeeds } from '@/lib/seo/canonical'
import { organizationJsonLd, organizationRef } from '@/lib/seo/jsonld'
import { FreshLinks } from '@/components/marketing/FreshLinks'

// The page is static: the news feed and newsletter moved off the homepage (see /news).
export const revalidate = 300

export const metadata = canonicalWithFeeds('/')

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'NextChapter',
  url: 'https://launchyournextchapter.com',
  description:
    'NextChapter, the leading job transition platform, gives unemployed professionals the structure, support, jobs, learning and resources to get back to work faster. Free to join. Free for Members, always.',
  publisher: organizationRef(),
}

export default function Home() {
  return (
    <>
      <StructuredData data={jsonLd} />
      <StructuredData data={organizationJsonLd()} />
      <NewHome fresh={<FreshLinks tone="dark" placement="home" jobs={false} />} />
    </>
  )
}
