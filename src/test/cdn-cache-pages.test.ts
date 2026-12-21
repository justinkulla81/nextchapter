import { describe, expect, it } from 'vitest'
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'
import nextConfig from '../../next.config'

// Long-tail record pages are rendered per request and kept by the CDN (Vercel-CDN-Cache-Control), not ISR: ISR bills every saved
// page as writes. The header must reach exactly those pages: on an ISR page it upsets ISR's own caching.

const SITE = 'https://launchyournextchapter.com'
async function cdnHeader(path: string): Promise<string | null> {
  const res = await unstable_getResponseFromNextConfig({ url: `${SITE}${path}`, nextConfig })
  return res.headers.get('vercel-cdn-cache-control')
}

describe('CDN-cached record pages', () => {
  it.each([
    ['/jobs/cms50uhg500hxsc07zm7dcn85', 'max-age=259200'],
    ['/employers/acme-corp', 'max-age=604800'],
    ['/places/alabama/city/huntsville', 'max-age=604800'],
    ['/places/texas/county/harris-county', 'max-age=604800'],
    ['/higher-education/ohio/ohio-state-university', 'max-age=604800'],
    ['/layoffs/company/acme', 'max-age=86400'],
    ['/workforce-boards/ohio/ohio-means-jobs-cuyahoga', 'max-age=604800'],
    ['/job-centers/texas/workforce-solutions-austin', 'max-age=604800'],
    ['/economic-development/iowa/iowa-economic-development-authority', 'max-age=604800'],
  ])('%s is kept by the CDN', async (path, value) => {
    expect(await cdnHeader(path)).toBe(value)
  })

  it('leaves the employer sitemap on its own (sitemap) rule', async () => {
    expect(await cdnHeader('/employers/sitemap.xml')).not.toBe('max-age=604800')
    expect(await cdnHeader('/job-centers/sitemap/0.xml')).not.toBe('max-age=604800')
  })

  it.each([
    '/employers',
    '/employers/acme-corp/opengraph-image',
    '/places/alabama',
    '/higher-education/majors/nursing',
    '/higher-education/ohio',
    '/layoffs/company',
    '/layoffs/company/acme/statement',
    '/jobs/industry/tech',
    '/jobs/type/remote',
    '/workforce-boards/ohio',
    '/workforce-boards/ohio/ohio-means-jobs-cuyahoga/opengraph-image',
    '/job-centers/texas',
    '/economic-development/iowa',
  ])('%s (ISR or another page) gets no CDN header', async (path) => {
    expect(await cdnHeader(path)).toBeNull()
  })
})
