import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { decide, routePattern } from '@/lib/not-found/pending-deploy'

// The 404 alerts of 2026-12-20: two ranking pages merged in the afternoon and opened before the batch deploy shipped them.
const RANKING = '/rankings/places/places-recruiting-remote-workers-to-move-there'
const APP = ['src/app/rankings/places/[slug]/page.tsx', 'src/app/places/[state]/city/[city]/page.tsx', 'src/app/about/page.tsx', 'src/app/i/[slug]/(portal)/hub/page.tsx']
const tree = async () => APP

describe('route patterns', () => {
  it('turns a route file into the addresses it serves', () => {
    expect(routePattern('src/app/rankings/places/[slug]/page.tsx')?.test(RANKING)).toBe(true)
    expect(routePattern('src/app/i/[slug]/(portal)/hub/page.tsx')?.test('/i/acme/hub')).toBe(true)
    expect(routePattern('src/app/docs/[...path]/page.tsx')?.test('/docs/a/b')).toBe(true)
    expect(routePattern('src/app/page.tsx')?.test('/')).toBe(true)
    expect(routePattern('src/app/about/page.tsx')?.test('/about/team')).toBe(false)
    expect(routePattern('src/lib/rankings/place-lists.ts')).toBeNull()
    expect(routePattern('src/app/_parts/page.tsx')).toBeNull()
  })
})

describe('whether a 404 waits for the next deploy', () => {
  it('holds a new slug of an existing page type when main changed the code behind it', async () => {
    expect(await decide(RANKING, ['src/lib/rankings/place-lists.ts'], tree)).toMatch(/code behind/)
  })
  it('holds an address a new page in main serves', async () => {
    expect(await decide('/demo/louisville-talent', ['src/app/demo/louisville-talent/page.tsx'], tree)).toMatch(/adds or changes the page/)
  })
  it('holds when main changes redirects', async () => {
    expect(await decide('/i', ['next.config.ts'], tree)).toMatch(/redirects/)
  })
  it('emails now when nothing undeployed could add the page', async () => {
    expect(await decide('/no-such-page', ['src/lib/rankings/place-lists.ts'], tree)).toBeNull()
    expect(await decide(RANKING, ['docs/notes.md', 'src/test/x.test.ts'], tree)).toBeNull()
    expect(await decide('/about/team', ['src/app/about/page.tsx'], tree)).toBeNull()
  })
  it('emails now if GitHub cannot list the app', async () => {
    expect(await decide(RANKING, ['src/lib/x.ts'], async () => null)).toBeNull()
  })
})
