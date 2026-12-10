import { describe, it, expect } from 'vitest'
import { readLayoffHeadline, readWorkforceEvent } from '@/lib/warn/news-headline'

// A headquarters move is not a layoff. These were all filed and shown as layoffs before 2026-12-10 (EiDLexit asked to be taken down).
describe('headquarters moves', () => {
  it('are not read as a layoff when no jobs are named', () => {
    for (const h of [
      'EiDLexit Moves Headquarters to Houston',
      'EiDLexit Relocates Corporate Headquarters From Dallas to Houston',
      'Hasbro Moves Headquarters to Boston Seaport',
      'Jack in the Box Moves Headquarters From San Diego to Orange County, California',
      'Envista to move headquarters to Irvine',
      'Mary Kay moving global headquarters from Addison to Plano',
      'K. Hovnanian Relocates Corporate Headquarters to Bell Works in Holmdel',
      'FM to move global HQ to downtown Providence, closing Johnston corporate campus',
      'Unbound Relocates HQ to UAE, Unveils $200 Million Fund III at ADGM',
    ]) expect(readLayoffHeadline(h), h).toBeNull()
  })

  it('still count when the headline says jobs go or are lost', () => {
    expect(readLayoffHeadline('Acme to relocate headquarters to Texas, cutting 300 jobs')).toMatchObject({ company: 'Acme' })
    expect(readLayoffHeadline('Globex moving headquarters, 200 employees to lose jobs')).toMatchObject({ company: 'Globex' })
  })

  it('are labelled a relocation whatever the verb form', () => {
    expect(readWorkforceEvent('EiDLexit Moves Headquarters to Houston')).toBe('relocation')
    expect(readWorkforceEvent('Envista to move headquarters to Irvine')).toBe('relocation')
    expect(readWorkforceEvent('Chevron moved its corporate offices to Houston')).toBe('relocation')
    expect(readWorkforceEvent('Acme lays off 300 workers')).toBe('layoff')
  })

  it('leaves closures and plain layoffs alone', () => {
    expect(readLayoffHeadline('Starbucks to close its Seattle office')).toMatchObject({ company: 'Starbucks' })
    expect(readLayoffHeadline('Disney lays off around 300 employees')).toMatchObject({ company: 'Disney', employees: 300 })
  })
})
