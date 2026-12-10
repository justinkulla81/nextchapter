import { describe, it, expect, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { groupEmployerBoards } from '@/lib/jobs/competitor-board-employer-feed'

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
    ])
    expect(g.smartrecruiters).toEqual([{ token: 'HenryFordHealth1', employer: 'Henry Ford Health', place: 'United States', states: ['MI', 'OH'] }])
    expect(g.workday).toEqual([{ host: 'acme.wd5', site: 'External', employer: 'Acme', place: 'United States', states: ['OH'] }])
    expect(g.ukg[0]).toMatchObject({ host: 'recruiting.ultipro.com', tenant: 'BNK1', guid: 'guid-1' })
    expect(g.oracle[0]).toMatchObject({ host: 'x.fa.us2.oraclecloud.com', site: 'CX_1' })
    expect(g.lever).toEqual([])
    expect(g.greenhouse).toEqual([])
  })
})
