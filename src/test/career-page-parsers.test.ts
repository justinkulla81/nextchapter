import { describe, expect, it } from 'vitest'
import {
  avatureJobLinks,
  firstUsPlace,
  parseAvaturePage,
  parseSuccessFactorsPage,
  parseTaleoPage,
} from '@/lib/jobs/career-page-parsers'

const sf = `<div itemscope itemtype="http://schema.org/JobPosting">
<span itemprop="title">Financial Analyst II</span>
<span itemprop="datePosted">Dec 1, 2026</span>
<div itemprop="jobLocation" itemscope><div itemprop="address" itemscope>
<meta itemprop="addressLocality" content="Melbourne"><meta itemprop="addressRegion" content="FL">
<meta itemprop="addressCountry" content="US"></div></div>
<span itemprop="description"><p>Build the forecast.</p></span></div>`

function taleo(items: string[]): string {
  return `<script>api.fillList('requisitionDescriptionInterface', 'descRequisition', [${items.map((x) => `'${x}'`).join(',')}]);</script>`
}

describe('career page parsers', () => {
  it('reads a SuccessFactors microdata page', () => {
    const p = parseSuccessFactorsPage(sf)
    expect(p?.title).toBe('Financial Analyst II')
    expect(p?.state).toBe('FL')
    expect(p?.description).toContain('Build the forecast')
  })

  it('skips a SuccessFactors page abroad', () => {
    expect(parseSuccessFactorsPage(sf.replace('content="US"', 'content="GB"'))?.state ?? null).toBeNull()
  })

  it('reads a Taleo page and its US location', () => {
    const items = Array.from({ length: 20 }, () => '')
    items[9] = 'Staff Accountant'
    items[14] = 'United States-Ohio-Cleveland'
    items[15] = 'Full-time'
    items[16] = '!*!%3Cp%3EClose%20the%20books.%3C%2Fp%3E'
    const p = parseTaleoPage(taleo(items))
    expect(p?.title).toBe('Staff Accountant')
    expect(p?.state).toBe('OH')
    expect(p?.city).toBe('Cleveland')
    expect(p?.employmentType).toBe('full_time')
  })

  it('uses the board state for a Taleo page that names only the town', () => {
    const items = Array.from({ length: 20 }, () => '')
    items[9] = 'Research Analyst'
    items[14] = 'Colorado Springs'
    expect(parseTaleoPage(taleo(items))).toBeNull()
    expect(parseTaleoPage(taleo(items), 'CO')?.state).toBe('CO')
  })

  it('reads an Avature page and its job links', () => {
    const page = `<h2 class="banner__text__title">Senior Auditor</h2>
<div class="article__content__view__field"><div class="article__content__view__field__label">Location(s)</div><div class="article__content__view__field__value">Wichita, Kansas</div></div>
<div class="article__content__view__field"><div class="article__content__view__field__value"><p>Audit the plants.</p></div></div>
<a href="https://kochcareers.avature.net/careers/JobDetail/Senior-Auditor/12345">x</a>`
    const p = parseAvaturePage(page)
    expect(p?.title).toBe('Senior Auditor')
    expect(p?.state).toBe('KS')
    expect(avatureJobLinks(page, 'kochcareers.avature.net')).toEqual([
      'https://kochcareers.avature.net/careers/JobDetail/Senior-Auditor/12345',
    ])
  })

  it('finds the first US place in page text', () => {
    expect(firstUsPlace('<li>Atlanta, Georgia, United States</li>')).toEqual({ location: 'Atlanta, GA', state: 'GA', city: 'Atlanta' })
    expect(firstUsPlace('<li>London, England, United Kingdom</li>')).toBeNull()
  })
})
