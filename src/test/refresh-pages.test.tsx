import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }))
vi.mock('@/app/contact/actions', () => ({ submitContactForm: vi.fn() }))

import { NewHome } from '@/components/home/NewHome'
import { LaidOffPage } from '@/components/start/LaidOffPage'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { BuyerPageView } from '@/components/marketing/BuyerPageView'
import { CollegeIntegrationsList } from '@/components/marketing/CollegeIntegrationsList'
import { EDO_PAGE } from '@/lib/marketing/chamber-edo-pages'
import { PORTAL_PAGES } from '@/lib/marketing/portal-pages'
import { HUB_COPY } from '@/lib/marketing/portal-pages/hub'
import ForOrganizationsPage from '@/app/for-organizations/page'
import { ALL_STATE_CODES } from '@/lib/seo/states'
import { PERSONA_FAQ } from '@/lib/constants/persona-faq'

// The 2027 pages (owner, 2026-12-30): one headline, one orange action, one footer, and no link to a page that does not exist.
const pages: Record<string, string> = {
  home: renderToStaticMarkup(<NewHome />),
  'laid-off': renderToStaticMarkup(<LaidOffPage title="Laid off? Know what to do this week." faq={PERSONA_FAQ['laid-off']} />),
  ...Object.fromEntries(PORTAL_PAGES.map((p) => [p.seo.path, renderToStaticMarkup(<OrgPage content={p.content}>{p.seo.path.endsWith('integrations') && <CollegeIntegrationsList />}</OrgPage>)])),
  [EDO_PAGE.path]: renderToStaticMarkup(<BuyerPageView c={EDO_PAGE} />),
  '/for-organizations': renderToStaticMarkup(<ForOrganizationsPage />),
}

const routeExists = (path: string) => {
  let dir = join(process.cwd(), 'src/app')
  // next.config.ts serves the college and workforce portals' addresses from src/app/i.
  for (const part of path.replace(/^\/(highered|workforce)\//, '/i/').split('/').filter(Boolean)) {
    if (existsSync(join(dir, part))) dir = join(dir, part)
    else if (['[slug]', '[persona]', '[state]', '[metric]'].some((d) => existsSync(join(dir, d)))) return true
    else return false
  }
  return true
}

describe.each(Object.entries(pages))('%s', (name, html) => {
  it('has one headline and one footer', () => {
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html.match(/<footer/g)).toHaveLength(1)
  })
  it('links only to pages that exist', () => {
    const paths = [...html.matchAll(/href="(\/[^"?#]*)/g)].map((m) => m[1])
    expect(paths.length).toBeGreaterThan(40)
    for (const p of new Set(paths)) expect(routeExists(p), p).toBe(true)
  })
  it('asks for one thing', () => {
    const labels = [...html.matchAll(/<(a|button)[^>]*\bbg-action\b[^>]*>(.*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, ''))
    expect(new Set(labels).size, `${name}: ${labels.join(' | ')}`).toBeLessThanOrEqual(1)
  })
})

const contactSources = readFileSync(join(process.cwd(), 'src/app/contact/actions.ts'), 'utf8')

describe.each(PORTAL_PAGES.map((p) => [p.seo.path, p.content] as const))('organization page %s', (path, c) => {
  const html = pages[path]
  it('speaks to the organization: no job seeker button, its own log in, a short form at #talk', () => {
    expect(html).not.toContain('hireability score')
    expect(html).toContain(`href="${c.loginHref}"`)
    expect(html).toContain('id="talk"')
    for (const f of ['fullName', 'email', 'organization']) expect(html).toContain(`name="${f}"`)
    // The optional question is there when the page's action is somewhere else (sign up, claim, a call).
    expect(html.includes('name="question"')).toBe(c.primary.href !== '#talk')
  })
  it('sends a source the contact form accepts and a message long enough to pass', () => {
    expect(contactSources).toContain(`'${c.form.source}'`)
    expect(c.form.request.length).toBeGreaterThan(10)
  })
  it('a page that says "Claim your page" has #claim and a plain link to every state', () => {
    if (c.primary.href !== '#claim') return expect(c.claim).toBeUndefined()
    expect(html).toContain('id="claim"')
    expect(html.match(new RegExp(`href="/${c.claim!.directory.path}/[a-z-]+"`, 'g'))?.length).toBeGreaterThanOrEqual(ALL_STATE_CODES.length)
  })
})

it('the page for organizations keeps #contact and a source the form accepts', () => {
  expect(pages['/for-organizations']).toContain('id="contact"')
  expect(contactSources).toContain(`'${HUB_COPY.form.source}'`)
})

// Owner, 2026-12-30: the chambers page merged into economic development, four college pages into higher education.
it('merged pages forward to a page that still speaks to their audience', async () => {
  const { default: config } = await import('../../next.config')
  const rules = await config.redirects!()
  const to = (source: string) => rules.find((r) => r.source === source)
  expect(to('/for-chambers')).toMatchObject({ destination: '/for-economic-development#chambers', permanent: true })
  expect(pages['/for-economic-development']).toContain('id="chambers"')
  const college = rules.find((r) => r.source.startsWith('/for-colleges/:page('))
  expect(college).toMatchObject({ destination: '/higher-education', permanent: true })
  for (const p of ['alumni-engagement', 'alumni-outcomes', 'alumni-giving', 'alumni-career-services']) expect(college!.source).toContain(p)
  expect(college!.source).not.toContain('integrations')
})
