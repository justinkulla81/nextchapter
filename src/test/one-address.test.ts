import { describe, expect, it } from 'vitest'
import { atOneAddress, oneAddress, ONE_ADDRESS_HOSTS } from '@/lib/jobs/one-address'
import { NATIONAL_ORACLE_BOARDS } from '@/lib/jobs/oracle-national-boards'

const job = (host: string, site: string, id = 35663) => `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${id}`
const DEKALB = 'ertd.fa.us2.oraclecloud.com'

describe('one address for a job listed at two', () => {
  it('moves a job to the address the Oracle feed reads, and the feed reads only that one', () => {
    for (const host of ONE_ADDRESS_HOSTS) {
      const sites = NATIONAL_ORACLE_BOARDS.filter((b) => b.host === host)
      expect(sites, host).toHaveLength(1)
      expect(oneAddress(job(host, 'CX'))).toBe(job(host, sites[0].site))
      expect(oneAddress(job(host, sites[0].site))).toBe(job(host, sites[0].site))
    }
  })
  it('leaves every other link alone', () => {
    for (const u of [job('eofd.fa.us6.oraclecloud.com', 'CX'), 'https://jobs.lever.co/acme/1', '']) expect(oneAddress(u)).toBe(u)
  })
  it('keeps one of two copies in an import, whichever comes first', () => {
    const a = { url: job(DEKALB, 'CX') }, b = { url: job(DEKALB, 'CX_1001') }, other = { url: 'https://jobs.lever.co/acme/1' }
    expect(atOneAddress([a, b, other])).toEqual([b, other])
    expect(atOneAddress([b, a])).toEqual([b])
    expect(atOneAddress([a, { ...a }]).map((j) => j.url)).toEqual([b.url])
  })
  it('points a duplicate at the kept address', () => {
    expect(atOneAddress([{ url: 'https://jooble.org/jdp/1', duplicateOf: job(DEKALB, 'CX') }])[0].duplicateOf).toBe(job(DEKALB, 'CX_1001'))
  })
})
