import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }))
vi.mock('@/app/contact/actions', () => ({ submitContactForm: vi.fn() }))

import { NewHome } from '@/components/home/NewHome'
import { LaidOffPage } from '@/components/start/LaidOffPage'
import { OrgPage } from '@/components/marketing/refresh/OrgPage'
import { OUTPLACEMENT, OUTPLACEMENT_EXTRAS } from '@/lib/marketing/portal-pages/outplacement'
import { PERSONA_FAQ } from '@/lib/constants/persona-faq'

// The 2027 pages (owner, 2026-12-30): one headline, one orange action, one footer, and no link to a page that does not exist.
const pages = {
  home: renderToStaticMarkup(<NewHome />),
  'laid-off': renderToStaticMarkup(<LaidOffPage title="Laid off? Know what to do this week." faq={PERSONA_FAQ['laid-off']} />),
  outplacement: renderToStaticMarkup(<OrgPage content={OUTPLACEMENT.content} extras={OUTPLACEMENT_EXTRAS} />),
}

const routeExists = (path: string) => {
  let dir = join(process.cwd(), 'src/app')
  for (const part of path.split('/').filter(Boolean)) {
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

describe('outplacement', () => {
  it('has no job seeker button in the header, keeps #talk and asks three things', () => {
    expect(pages.outplacement).not.toContain('hireability score')
    expect(pages.outplacement).toContain('id="talk"')
    for (const f of ['fullName', 'email', 'organization']) expect(pages.outplacement).toContain(`name="${f}"`)
    expect(pages.outplacement).not.toContain('<textarea')
  })
  it('sends a source the contact form accepts and a message long enough to pass', () => {
    expect(readFileSync(join(process.cwd(), 'src/app/contact/actions.ts'), 'utf8')).toContain(`'${OUTPLACEMENT_EXTRAS.form.source}'`)
    expect(OUTPLACEMENT_EXTRAS.form.request.length).toBeGreaterThan(10)
  })
})
