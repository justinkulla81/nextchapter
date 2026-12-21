import { describe, expect, it } from 'vitest'
import { boardOf, groupByBoard, jobKeyOf, judgeBoard, listedKeys, workdayKey } from '@/lib/jobs/board-reverify-rules'

describe('boardOf', () => {
  it('reads the board and list API of each system', () => {
    expect(boardOf('https://job-boards.greenhouse.io/komodohealth/jobs/4736281005')).toEqual({
      system: 'greenhouse', key: 'greenhouse:komodohealth', api: 'https://boards-api.greenhouse.io/v1/boards/komodohealth/jobs',
    })
    expect(boardOf('https://job-boards.eu.greenhouse.io/clinchoice/jobs/4894678101')?.api).toBe('https://boards-api.eu.greenhouse.io/v1/boards/clinchoice/jobs')
    expect(boardOf('https://boards.greenhouse.io/applovin/jobs/123456?gh_jid=123456')?.key).toBe('greenhouse:applovin')
    expect(boardOf('https://jobs.lever.co/palantir/0b1c2d3e-aaaa-bbbb-cccc-1234567890ab')?.api).toBe('https://api.lever.co/v0/postings/palantir?mode=json')
    expect(boardOf('https://jobs.ashbyhq.com/Sierra/0b1c2d3e-aaaa-bbbb-cccc-1234567890ab')?.key).toBe('ashby:sierra')
    expect(boardOf('https://jobs.smartrecruiters.com/Visa/743999912345678-senior-analyst')?.system).toBe('smartrecruiters')
    expect(boardOf('https://kbr.wd5.myworkdayjobs.com/KBR_Careers/job/Houston-Texas/Data-Scientist_R2128453')).toEqual({
      system: 'workday', key: 'workday:kbr.wd5.myworkdayjobs.com/KBR_Careers', api: 'https://kbr.wd5.myworkdayjobs.com/wday/cxs/kbr/KBR_Careers/jobs',
    })
    expect(boardOf('https://kbr.wd5.myworkdayjobs.com/en-US/KBR_Careers/job/Houston-Texas/Data-Scientist_R2128453')?.key).toBe('workday:kbr.wd5.myworkdayjobs.com/KBR_Careers')
  })
  it('leaves other links alone', () => {
    expect(boardOf('https://jooble.org/desc/123')).toBeNull()
    expect(boardOf('https://careers-nyu.icims.com/jobs/16985/development-associate/job')).toBeNull()
    expect(boardOf('not a url')).toBeNull()
  })
})

describe('job keys', () => {
  it('match between a stored link and the board list', () => {
    expect(jobKeyOf('greenhouse', 'https://job-boards.greenhouse.io/x/jobs/4736281005')).toBe('4736281005')
    expect(jobKeyOf('greenhouse', 'https://boards.greenhouse.io/x/jobs/1?gh_jid=77')).toBe('77')
    expect(jobKeyOf('smartrecruiters', 'https://jobs.smartrecruiters.com/Visa/743999912345678-senior-analyst')).toBe('743999912345678')
    expect(jobKeyOf('workday', 'https://pimacounty.wd5.myworkdayjobs.com/pimacareers/job/Tucson-AZ/Engineering-Assistant-II_JR104761-1')).toBe('jr104761-1')
    expect(workdayKey('no-underscore')).toBeNull()
    expect(listedKeys('workday', { jobPostings: [{ externalPath: '/job/Tucson-AZ/Engineering-Assistant-II_JR104761-1' }] })).toEqual(['jr104761-1'])
    expect(listedKeys('greenhouse', { jobs: [{ id: 4736281005 }] })).toEqual(['4736281005'])
    expect(listedKeys('lever', [{ id: 'ABC' }])).toEqual(['abc'])
  })
})

describe('judgeBoard', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `u${i}`, key: `k${i}` }))
  it('confirms listed jobs and archives missing ones from a complete list', () => {
    const v = judgeBoard(rows(3), new Set(['k0', 'k1', 'other']), true)
    expect(v.live).toEqual(['u0', 'u1'])
    expect(v.missing).toEqual(['u2'])
    expect(v.archive).toBe(true)
  })
  it('archives nothing from a partial list, an empty list, or a board that looks moved', () => {
    expect(judgeBoard(rows(3), new Set(['k0']), false).archive).toBe(false)
    expect(judgeBoard(rows(3), new Set(), true).archive).toBe(false)
    expect(judgeBoard(rows(20), new Set(['x0', 'x1']), true).archive).toBe(false)
  })
  it('archives many missing jobs when the board still lists some of ours (they closed)', () => {
    expect(judgeBoard(rows(38), new Set(['k0', 'k1']), true).archive).toBe(true)
  })
})

describe('groupByBoard', () => {
  it('groups jobs by board, biggest first', () => {
    const g = groupByBoard([
      { id: '1', url: 'https://jobs.lever.co/a/x1' },
      { id: '2', url: 'https://job-boards.greenhouse.io/b/jobs/11' },
      { id: '3', url: 'https://boards.greenhouse.io/b/jobs/12' },
      { id: '4', url: 'https://example.com/job/1' },
    ])
    expect(g.map((x) => [x.board.key, x.rows.length])).toEqual([['greenhouse:b', 2], ['lever:a', 1]])
  })
})
