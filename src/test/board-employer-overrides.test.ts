import { describe, expect, it } from 'vitest'
import { boardEmployerOverride } from '@/lib/jobs/board-employer-overrides'
import { NATIONAL_ORACLE_BOARDS } from '@/lib/jobs/oracle-national-boards'

describe('boards the crawler files under the wrong employer', () => {
  it('files the Greenhouse "hillel" board under Hillel International, whatever its host', () => {
    expect(boardEmployerOverride('https://job-boards.greenhouse.io/hillel/jobs/4760639005')).toBe('Hillel International')
    expect(boardEmployerOverride('https://boards.greenhouse.io/hillel/jobs/4760639005?gh_jid=4760639005')).toBe('Hillel International')
  })
  it('files an Oracle career site under the employer the site names, the same as the Oracle feed does', () => {
    const job = (host: string, site: string) => `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/123`
    expect(boardEmployerOverride(job('egug.fa.us2.oraclecloud.com', 'cx_1'))).toBe('American Express')
    expect(boardEmployerOverride(job('ertd.fa.us2.oraclecloud.com', 'CX_1001'))).toBe('DeKalb County Georgia')
    expect(boardEmployerOverride(job('eofd.fa.us6.oraclecloud.com', 'CX'))).toBeNull()
    const named = NATIONAL_ORACLE_BOARDS.map((b) => [b.employer, boardEmployerOverride(job(b.host, b.site))]).filter(([, o]) => o)
    expect(named).toHaveLength(6)
    for (const [employer, override] of named) expect(override).toBe(employer)
  })
  it('leaves every other board and link alone', () => {
    expect(boardEmployerOverride('https://job-boards.greenhouse.io/hillelacademy/jobs/1')).toBeNull()
    expect(boardEmployerOverride('https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?jobId=670066')).toBeNull()
    expect(boardEmployerOverride('not a url')).toBeNull()
  })
})
