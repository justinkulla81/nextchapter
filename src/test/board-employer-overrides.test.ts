import { describe, expect, it } from 'vitest'
import { boardEmployerOverride } from '@/lib/jobs/board-employer-overrides'

describe('boards the crawler files under the wrong employer', () => {
  it('files the Greenhouse "hillel" board under Hillel International, whatever its host', () => {
    expect(boardEmployerOverride('https://job-boards.greenhouse.io/hillel/jobs/4760639005')).toBe('Hillel International')
    expect(boardEmployerOverride('https://boards.greenhouse.io/hillel/jobs/4760639005?gh_jid=4760639005')).toBe('Hillel International')
  })
  it('leaves every other board and link alone', () => {
    expect(boardEmployerOverride('https://job-boards.greenhouse.io/hillelacademy/jobs/1')).toBeNull()
    expect(boardEmployerOverride('https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?jobId=670066')).toBeNull()
    expect(boardEmployerOverride('not a url')).toBeNull()
  })
})
