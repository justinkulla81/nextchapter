import { describe, expect, it } from 'vitest'
import { internshipPlace } from '@/lib/internships/geocode'

describe('internshipPlace', () => {
  it('reads a town, state and covered metro', () => {
    expect(internshipPlace('Louisville, KY')).toEqual({ locationCity: 'Louisville', locationState: 'KY', cbsaCode: '31140' })
    expect(internshipPlace('Austin, Texas, United States').cbsaCode).toBe('12420')
  })
  it('leaves remote, statewide and empty locations unplaced', () => {
    for (const l of ['Remote', 'Statewide, KY', '', null]) expect(internshipPlace(l)).toEqual({ locationCity: null, locationState: null, cbsaCode: null })
  })
})
