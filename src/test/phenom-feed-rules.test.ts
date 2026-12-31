import { describe, expect, it } from 'vitest'
import { boardsForRun, heldTwice, isUsJob, jobTokens, linkToken, listLocation, localePath, phenomJobUrl, PHENOM_GROUPS, type PhenomListJob } from '@/lib/jobs/phenom-feed-rules'
import { PHENOM_FEED_BOARDS } from '@/lib/jobs/phenom-boards'

describe('phenom feed rules', () => {
  it('keeps US jobs only', () => {
    expect(isUsJob({ country: 'United States' })).toBe(true)
    expect(isUsJob({ country: 'United States of America' })).toBe(true)
    expect(isUsJob({ country: 'Canada' })).toBe(false)
    expect(isUsJob({ cityStateCountry: 'Endicott, New York, United States' })).toBe(true)
  })
  it('matches stored links by jobId or jobSeqNo', () => {
    expect(linkToken('https://jobs.baesystems.com/global/en/job/117708BR/Some-Title')).toBe('117708br')
    expect(linkToken('https://jobs.baesystems.com/us/en/job/BAE1US117708BREXTERNAL')).toBe('bae1us117708brexternal')
    expect(jobTokens({ jobId: '117708BR', jobSeqNo: 'BAE1US117708BREXTERNAL' })).toEqual(['117708br', 'bae1us117708brexternal'])
  })
  it('reads the locale path and builds the job link', () => {
    expect(localePath('https://careers.pnc.com/global/en')).toBe('global/en')
    expect(localePath('/us/en/')).toBe('us/en')
    expect(localePath(null)).toBe('us/en')
    expect(phenomJobUrl('careers.pnc.com', 'global/en', 'R184157')).toBe('https://careers.pnc.com/global/en/job/R184157')
    expect(phenomJobUrl('careers.kohls.com', '', 'R467714')).toBe('https://careers.kohls.com/job/R467714')
    expect(listLocation({ city: 'Northbrook', state: 'Illinois' })).toBe('Northbrook, Illinois')
  })
  it('lists every board once in PHENOM_GROUPS hours', () => {
    const seen = new Set<string>()
    for (let h = 0; h < PHENOM_GROUPS; h++) boardsForRun(PHENOM_FEED_BOARDS, new Date(h * 3_600_000)).forEach((b) => seen.add(b.host))
    expect(seen.size).toBe(PHENOM_FEED_BOARDS.length)
    expect(new Set(PHENOM_FEED_BOARDS.map((b) => b.host)).size).toBe(PHENOM_FEED_BOARDS.length)
  })
})

describe('splitByExisting', () => {
  it('creates jobs no row holds, reopens archived rows at the same address, and leaves open rows alone', async () => {
    const { splitByExisting } = await import('@/lib/jobs/phenom-feed-rules')
    const a = 'https://jobs.tjx.com/us/en/job/TJCOGLOBALREQ175032EXTERNALENGLOBAL'
    const b = 'https://jobs.tjx.com/us/en/job/B'
    const c = 'https://jobs.tjx.com/us/en/job/C'
    const out = splitByExisting([{ url: a }, { url: b }, { url: c }], [
      { id: 'r1', url: a, archivedAt: new Date('2026-12-19') },
      { id: 'r2', url: c, archivedAt: null },
    ])
    expect(out.fresh.map((k) => k.url)).toEqual([b])
    expect(out.reopen).toEqual([{ job: { url: a }, id: 'r1' }])
  })
})

describe('heldTwice: a job open under our row and another source\'s (2026-12-31)', () => {
  const job = { jobId: '2002242', jobSeqNo: 'CISCISGLOBAL2002242EXTERNALENGLOBAL' } as PhenomListJob
  const crawl = { id: 'c', url: 'https://careers.cisco.com/global/en/job/CISCISGLOBAL2002242EXTERNALENGLOBAL/Photonic-Packaging-Engineer', archivedAt: null, addedBy: 'ncrawl' }
  const ours = { id: 'o', url: 'https://careers.cisco.com/global/en/job/2002242', archivedAt: null, addedBy: 'phenom_feed' }
  it('our row steps aside for the open crawler row of the same job', () => {
    expect([...heldTwice([crawl, ours], [job], 'phenom_feed')]).toEqual([['o', 'c']])
  })
  it('keeps ours when the other row is closed, or holds another job', () => {
    expect(heldTwice([{ ...crawl, archivedAt: new Date() }, ours], [job], 'phenom_feed').size).toBe(0)
    expect(heldTwice([{ ...crawl, url: 'https://careers.cisco.com/global/en/job/CISCISGLOBAL2009999EXTERNALENGLOBAL/x' }, ours], [job], 'phenom_feed').size).toBe(0)
  })
  it('a job no longer listed is not matched', () => {
    expect(heldTwice([crawl, ours], [], 'phenom_feed').size).toBe(0)
  })
})
