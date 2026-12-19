import { describe, expect, it } from 'vitest'
import { boardsForRun, isUsJob, jobTokens, linkToken, listLocation, localePath, phenomJobUrl, PHENOM_GROUPS } from '@/lib/jobs/phenom-feed-rules'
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
    expect(listLocation({ city: 'Northbrook', state: 'Illinois' })).toBe('Northbrook, Illinois')
  })
  it('lists every board once in PHENOM_GROUPS hours', () => {
    const seen = new Set<string>()
    for (let h = 0; h < PHENOM_GROUPS; h++) boardsForRun(PHENOM_FEED_BOARDS, new Date(h * 3_600_000)).forEach((b) => seen.add(b.host))
    expect(seen.size).toBe(PHENOM_FEED_BOARDS.length)
    expect(new Set(PHENOM_FEED_BOARDS.map((b) => b.host)).size).toBe(PHENOM_FEED_BOARDS.length)
  })
})
