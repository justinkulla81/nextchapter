import { describe, expect, it } from 'vitest'
import { isClearlyUsLocation, namesNonUsPlace } from '@/lib/jobs/us-location'
import { NON_US } from '@/lib/jobs/job-seniority-rules.generated'
import { screenImportedJob } from '@/lib/jobs/import-screen'

describe('US state names in a location', () => {
  it('reads New Mexico and Washington towns as US', () => {
    expect(isClearlyUsLocation('Albuquerque, New Mexico')).toBe(true)
    expect(namesNonUsPlace('', 'Albuquerque, New Mexico', NON_US)).toBe(false)
    expect(namesNonUsPlace('', 'Vancouver, Washington', NON_US)).toBe(false)
    expect(screenImportedJob('Financial Analyst', 'Santa Fe, New Mexico').keep).toBe(true)
  })
  it('still reads foreign places as foreign', () => {
    expect(namesNonUsPlace('', 'Mexico City, Mexico', NON_US)).toBe(true)
    expect(namesNonUsPlace('', 'Vancouver, BC', NON_US)).toBe(true)
  })
})

describe('Canadian addresses', () => {
  it('reads "City, ON, CA" as Canada, not California', () => {
    expect(screenImportedJob('Financial Analyst', 'Toronto, ON, CA').keep).toBe(false)
    expect(screenImportedJob('Financial Analyst', 'Fort Mcmurray, AB, CAN').keep).toBe(false)
    expect(screenImportedJob('Financial Analyst', 'Ontario, CA, US').keep).toBe(true)
    expect(screenImportedJob('Financial Analyst', 'San Jose, CA').keep).toBe(true)
  })
})
