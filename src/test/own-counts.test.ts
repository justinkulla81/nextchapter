import { describe, expect, it } from 'vitest'
import { ownCountKey, ownCountTarget } from '@/lib/market/own-counts-core'
import { isAdzunaUrl } from '@/lib/jobs/direct-replacement'

const t = (o: Partial<Parameters<typeof ownCountTarget>[0]>) => ownCountTarget({ roleType: null, primaryFunction: null, city: null, state: null, ...o })

describe('ownCountTarget', () => {
  it('counts the level the title names, in the state, and says so', () => {
    expect(t({ roleType: 'Director of Operations', primaryFunction: 'Operations', city: 'Boston', state: 'MA' })).toMatchObject({ fn: 'Operations', stages: ['DIRECTOR'], geo: 'MA' })
    expect(t({ roleType: 'Director of Operations', primaryFunction: 'Operations', state: 'Massachusetts' })!.label).toMatch(/^director-level .* roles in Massachusetts$/)
  })
  it('counts every level for a vague or missing target role', () => {
    expect(t({ roleType: 'Flexible', primaryFunction: 'People', state: 'PA' })).toMatchObject({ fn: 'Human Resources', stages: [], label: 'Human Resources roles in Pennsylvania' })
  })
  it('keeps the function of a senior title that names only a rank', () => {
    expect(t({ roleType: 'COO', primaryFunction: 'Operations', state: 'CA' })).toMatchObject({ fn: 'Operations', stages: ['VP', 'EXECUTIVE'] })
  })
  it('trusts the member over a stray keyword in the title', () => {
    expect(t({ roleType: 'Cloud Marketplace Operations Manager', primaryFunction: 'Operations', state: 'IL' })!.fn).toBe('Operations')
    expect(t({ roleType: 'Counselor', primaryFunction: 'Other', state: 'MI' })).toBeNull()
    expect(t({ roleType: 'CFO', primaryFunction: 'Executive Leadership', state: 'NY' })!.label).toBe('Executive Leadership roles in New York')
    expect(t({ primaryFunction: 'Project management', state: 'KY' })!.label).toBe('Project and program management roles in Kentucky')
  })
  it('is national with no place, and nothing for a place outside the US or no function', () => {
    expect(t({ primaryFunction: 'Finance' })).toMatchObject({ geo: null, label: 'Finance roles in the US' })
    expect(t({ primaryFunction: 'Sales', city: 'Dubai' })).toBeNull()
    expect(t({ primaryFunction: 'Sales', city: 'London', state: 'London' })).toBeNull()
    expect(t({ primaryFunction: 'General', state: 'CA' })).toBeNull()
  })
  it('files history apart from the old provider, the same for any city in the state', () => {
    const a = ownCountKey(t({ primaryFunction: 'Finance', city: 'Erie', state: 'PA' })!)
    expect(a).toEqual(ownCountKey(t({ primaryFunction: 'Finance', city: 'Philadelphia', state: 'Pennsylvania' })!))
    expect(a.targetRoleQuery.startsWith('own|')).toBe(true)
  })
})

describe('isAdzunaUrl', () => {
  it('matches Adzuna hosts only', () => {
    expect(isAdzunaUrl('https://www.adzuna.com/land/ad/1')).toBe(true)
    expect(isAdzunaUrl('https://www.adzuna.co.uk/jobs/1')).toBe(true)
    expect(isAdzunaUrl('https://jobs.example.com/?from=adzuna.com')).toBe(false)
    expect(isAdzunaUrl('not a url')).toBe(false)
  })
})
