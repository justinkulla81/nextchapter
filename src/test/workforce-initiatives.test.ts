import { describe, expect, it } from 'vitest'
import { initiativeKey, parseInitiatives, scoreInitiative } from '@/lib/workforce/initiatives-core'

const reply = `Here is what I found:
[{"kind":"talent attraction","name":"Ascend West Virginia","sponsor":"Ascend WV","level":"STATE","state":"WV","city":null,"audience":"WHITE_COLLAR",
  "summary":"Pays remote workers $12,000 to move to West Virginia towns. Targets professionals.","dollars":"$25,000,000","people":500,"status":"ACTIVE",
  "sourceUrl":"https://ascendwv.com/","sourceDate":"2025-06","contact":{"name":"Jane Roe","title":"Director","email":"info@ascendwv.com","phone":null}},
 {"kind":"MAYOR","name":"x","sponsor":"City","sourceUrl":"not a url","summary":"too short"},
 {"kind":"GOVERNOR","name":"Made Up Program","sponsor":"Governor","sourceUrl":"","summary":"No source, so it must be dropped entirely."}]`

describe('workforce initiatives', () => {
  it('reads the reply, keeps only sourced items, and never keeps a shared mailbox', () => {
    const items = parseInitiatives(reply, 'WV')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'TALENT_ATTRACTION', level: 'STATE', audience: 'WHITE_COLLAR', dollars: 25_000_000, people: 500, status: 'ACTIVE' })
    expect(items[0].contact).toMatchObject({ fullName: 'Jane Roe', title: 'Director', email: null })
    expect(items[0].sourceDate?.toISOString().slice(0, 7)).toBe('2025-06')
  })

  it('an empty answer is no items, not an error', () => {
    expect(parseInitiatives('[]', 'OH')).toEqual([])
    expect(parseInitiatives('nothing found', 'OH')).toEqual([])
  })

  it('one key per initiative however it is worded', () => {
    expect(initiativeKey({ name: 'The Ascend WV Program', state: 'WV' })).toBe(initiativeKey({ name: 'Ascend WV', state: 'WV' }))
  })

  it('ranks live, funded white-collar work with a contact in a layoff-hit area above an ended blue-collar one', () => {
    const now = new Date('2026-12-03')
    const good = scoreInitiative({ kind: 'WHITE_COLLAR_RETRAINING', audience: 'WHITE_COLLAR', status: 'ACTIVE', dollars: 12e6, sourceDate: new Date('2026-06-01'), contact: { fullName: 'A B', title: null, email: 'ab@x.gov', phone: null } }, { layoffWorkers12mo: 1500, now })
    const weak = scoreInitiative({ kind: 'EMPLOYER_RETRAINING', audience: 'BLUE_COLLAR', status: 'ENDED', dollars: null, sourceDate: null, contact: null }, { layoffWorkers12mo: 0, now })
    expect(good.score).toBe(97)
    expect(good.why).toContain('white-collar')
    expect(weak.score).toBeLessThan(10)
  })
})
