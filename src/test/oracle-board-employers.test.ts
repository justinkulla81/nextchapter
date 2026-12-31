import { describe, expect, it } from 'vitest'
import { GOV_ORACLE_BOARDS } from '@/lib/jobs/gov-oracle-boards'
import { NATIONAL_ORACLE_BOARDS } from '@/lib/jobs/oracle-national-boards'

describe('Oracle career sites', () => {
  it('files DeKalb County’s "DC Career Site" under the county, not the District of Columbia', () => {
    const sites = [...GOV_ORACLE_BOARDS, ...NATIONAL_ORACLE_BOARDS].filter((b) => b.host === 'ertd.fa.us2.oraclecloud.com')
    expect(sites.length).toBe(2)
    expect(new Set(sites.map((b) => b.employer))).toEqual(new Set(['DeKalb County Georgia']))
  })
})
