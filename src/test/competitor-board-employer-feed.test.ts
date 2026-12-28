import { describe, it, expect, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { groupEmployerBoards, inStates } from '@/lib/jobs/competitor-board-employer-feed'

describe('groupEmployerBoards', () => {
  it('reads each employer board once, with the states of every competitor board that lists it', () => {
    const g = groupEmployerBoards([
      { name: 'Henry Ford Health', system: 'smartrecruiters', systemKey: 'HenryFordHealth1', states: ['MI'] },
      { name: 'Henry Ford Health', system: 'smartrecruiters', systemKey: 'HenryFordHealth1', states: ['OH', 'MI'] },
      { name: 'Acme', system: 'workday', systemKey: 'acme.wd5|External', states: ['OH'] },
      { name: 'Bank', system: 'ukg', systemKey: 'recruiting.ultipro.com|BNK1|guid-1', states: ['MI'] },
      { name: 'Utility', system: 'oracle', systemKey: 'x.fa.us2.oraclecloud.com|CX_1', states: ['MI'] },
      { name: 'No states', system: 'lever', systemKey: 'nostates', states: [] },
      { name: 'University', system: 'other', systemKey: 'careers.umich.edu', states: ['MI'] },
      { name: 'Untraced', system: null, systemKey: null, states: ['MI'] },
      { name: 'Kleinfelder', system: 'icims', systemKey: 'careers-kleinfelder.icims.com', states: ['CA'] },
      { name: 'Parkland', system: 'csod', systemKey: 'parkland.csod.com|parkland|18', states: ['TX'] },
      { name: 'CHOA', system: 'careersite', systemKey: 'careers.choa.org', states: ['GA'] },
    ])
    expect(g.smartrecruiters).toEqual([{ token: 'HenryFordHealth1', employer: 'Henry Ford Health', place: 'United States', states: ['MI', 'OH'] }])
    expect(g.workday).toEqual([{ host: 'acme.wd5', site: 'External', employer: 'Acme', place: 'United States', states: ['OH'] }])
    expect(g.ukg[0]).toMatchObject({ host: 'recruiting.ultipro.com', tenant: 'BNK1', guid: 'guid-1' })
    expect(g.oracle[0]).toMatchObject({ host: 'x.fa.us2.oraclecloud.com', site: 'CX_1' })
    expect(g.lever).toEqual([{ token: 'nostates', employer: 'No states', place: 'United States', states: ['US'] }])
    expect(g.greenhouse).toEqual([])
    expect(g.icims).toEqual([{ host: 'careers-kleinfelder.icims.com', employer: 'Kleinfelder', place: 'United States', states: ['CA'] }])
    expect(g.csod[0]).toMatchObject({ host: 'parkland.csod.com', corp: 'parkland', siteId: 18 })
    expect(g.careersite[0]).toMatchObject({ host: 'careers.choa.org', states: ['GA'] })
  })
})

describe('national boards', () => {
  it('makes an employer on a national board national, whatever other boards list it', () => {
    const g = groupEmployerBoards([
      { name: 'Acme', system: 'greenhouse', systemKey: 'acme', states: ['OH'] },
      { name: 'Acme', system: 'greenhouse', systemKey: 'acme', states: [] },
      { name: 'Acme', system: 'greenhouse', systemKey: 'acme', states: ['MI'] },
    ])
    expect(g.greenhouse).toEqual([{ token: 'acme', employer: 'Acme', place: 'United States', states: ['US'] }])
  })
  it('keeps any US job for a national employer and only local jobs otherwise', () => {
    expect(inStates('Denver, CO', ['US'])).toBe(true)
    expect(inStates('Remote - US', ['US'])).toBe(true)
    expect(inStates('United States', ['US'])).toBe(true)
    expect(inStates('London, United Kingdom', ['US'])).toBe(false)
    expect(inStates('Denver, CO', ['MI'])).toBe(false)
    expect(inStates('Detroit, MI', ['MI', 'OH'])).toBe(true)
  })
})

describe('groupEmployerBoards: BambooHR and ADP', () => {
  it('builds BambooHR and ADP boards from their keys', () => {
    const g = groupEmployerBoards([
      { name: 'Fessler & Bowman', system: 'bamboohr', systemKey: 'fesslerbowman', states: ['MI'] },
      { name: 'Acme', system: 'adp', systemKey: '0f1e2d3c-4b5a-6978-8f9e-0a1b2c3d4e5f|19000101_000001', states: ['NE'] },
      { name: 'Beta', system: 'adp', systemKey: '1f1e2d3c-4b5a-6978-8f9e-0a1b2c3d4e5f|', states: ['IA'] },
      { name: 'UNMC', system: 'peopleadmin', systemKey: 'unmc.peopleadmin.com', states: ['NE'] },
    ])
    expect(g.bamboohr).toEqual([{ slug: 'fesslerbowman', employer: 'Fessler & Bowman', place: 'United States', states: ['MI'] }])
    expect(g.adp).toHaveLength(2)
    expect(g.adp[0]).toMatchObject({ cid: '0f1e2d3c-4b5a-6978-8f9e-0a1b2c3d4e5f', ccId: '19000101_000001', states: ['NE'] })
    expect(g.adp[1].ccId).toBeUndefined()
  })
})

describe('sites read page by page', () => {
  it('sends no request, not even for robots.txt, once the listing time is up', async () => {
    const { careerSite, icims } = await import('@/lib/jobs/competitor-board-employer-feed')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no request expected'))
    const board = { host: 'careers.example.com', employer: 'Example', place: 'United States', states: ['OH'] }
    for (const adapter of [careerSite([board]), icims([board])]) {
      expect(await adapter.list(board, Date.now() - 1)).toEqual({ posts: [], complete: false })
    }
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})
