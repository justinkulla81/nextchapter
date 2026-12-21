import { describe, expect, it } from 'vitest'
import { isBoardHost } from '@/lib/regions/board-domain'
import { PROJECT_DOMAINS, uncoveredDomains } from '@/lib/regions/domain-watch'

// Every domain the project serves for itself must be in OUR_HOSTS (board-domain.ts), or the proxy serves it as an organization's
// board. The list is src/lib/regions/project-domains.json; add a new domain there and to OUR_HOSTS in the same change.
describe('project domains', () => {
  it('lists today’s set', () => {
    expect(PROJECT_DOMAINS).toEqual(expect.arrayContaining([
      'launchyournextchapter.com', 'www.launchyournextchapter.com', 'employer.launchyournextchapter.com', 'candidate.launchyournextchapter.com',
      'coach.launchyournextchapter.com', 'recruiter.launchyournextchapter.com', 'organization.launchyournextchapter.com',
      'highered.launchyournextchapter.com', 'workforce.launchyournextchapter.com', 'admin.launchyournextchapter.com',
      'noexperienceneeded.ai', 'www.noexperienceneeded.ai', 'nextchapter-drab.vercel.app',
    ]))
  })
  it.each(PROJECT_DOMAINS)('%s is covered by OUR_HOSTS', (d) => {
    expect(isBoardHost(d)).toBe(false)
  })
  it('the weekly watch reports a domain that is neither ours nor a board address', () => {
    expect(uncoveredDomains(['launchyournextchapter.com', 'jobs.liveinlou.com', 'newsite.example.org', 'NewSite.example.org.'], ['jobs.liveinlou.com'])).toEqual(['newsite.example.org'])
    expect(uncoveredDomains(PROJECT_DOMAINS, [])).toEqual([])
  })
})
