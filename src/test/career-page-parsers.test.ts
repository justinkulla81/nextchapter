import { describe, expect, it } from 'vitest'
import {
  avatureJobLinks,
  cutStateOf,
  firstUsPlace,
  parseAvaturePage,
  slugState,
  successFactorsPlace,
  zipInState,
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

describe('SuccessFactors pages with a cut or missing place (2026-12-30 check)', () => {
  it('reads a country cut to two letters when the address is a US state and its ZIP code', () => {
    const metallus = `<h1 itemprop="title">Account Manager I/II</h1><meta itemprop="addressCountry" content="Ca"><meta itemprop="addressRegion" content="OH">
      <meta itemprop="addressLocality" content="Canton"><meta itemprop="postalCode" content="44706">
      <span itemprop="description" class="x"> </span><span itemprop="description" class="jobdescription"><p>Joining the Metallus team means a career.</p></span>`
    const p = parseSuccessFactorsPage(metallus)
    expect(p).toMatchObject({ state: 'OH', city: 'Canton', location: 'Canton, OH' })
    expect(p?.description).toContain('Joining the Metallus team')
    const mohawk = `<h1 itemprop="title">Director - IT Delivery</h1><meta itemprop="addressRegion" content="Geor"><meta itemprop="postalCode" content="30701">
      <meta itemprop="addressCountry" content="Un"><span class="jobGeoLocation">Calhoun, Georgia, United States, 30701</span>`
    expect(parseSuccessFactorsPage(mohawk)).toMatchObject({ state: 'GA', city: 'Calhoun' })
    // A cut country with a foreign region is still foreign.
    expect(parseSuccessFactorsPage(`<h1 itemprop="title">Analyst</h1><meta itemprop="addressCountry" content="Un"><meta itemprop="addressRegion" content="Engl">`)).toBeNull()
    expect(parseSuccessFactorsPage(`<h1 itemprop="title">Analyst</h1><meta itemprop="addressCountry" content="Ca"><meta itemprop="addressRegion" content="ON"><meta itemprop="postalCode" content="M9L 2Z7">`)).toBeNull()
  })

  it('reads the labelled fields and the address of a page with no place markup', () => {
    const te = `<span class="joblayouttoken-label">Posting City: </span> <span class="rtltextaligneligible">El Cajon </span>
      <span class="joblayouttoken-label">Job Country: </span> <span class="x">United States</span>
      <span class="joblayouttoken-label">State/Province: </span> <span class="x"></span>`
    expect(successFactorsPlace(te, 'https://careers.te.com/job/El-Cajon-Application-Regional-Lead-CA-92090/1457900400/')).toEqual({ location: 'El Cajon, CA', state: 'CA', city: 'El Cajon' })
    expect(successFactorsPlace(`<span class="joblayouttoken-label">Job Location (Short):</span> <span>Meridian, MS, 39301</span>`, 'https://careers.quiktrip.com/QuikTrip/job/Meridian-Store-Clerk-Meridian-MS-39301/1461361000/'))
      .toEqual({ location: 'Meridian, MS', state: 'MS', city: 'Meridian' })
    expect(successFactorsPlace('', 'https://careers.rossstores.com/job/HONOLULU-Area-Supervisor-HI-96815/1417500500/')).toMatchObject({ state: 'HI' })
    // A foreign country field wins over a state-like address.
    const india = `<span class="joblayouttoken-label">Job Country:</span> <span>India</span>`
    expect(successFactorsPlace(india, 'https://careers.te.com/job/Bangalore-STAFF-SCIENTIST-AI-KA-56007/1461315500/')).toBeNull()
  })

  it('takes a state from the address only when its ZIP code is that state\'s', () => {
    expect(slugState('https://careers.patrickind.com/job/Spring-Lake-Materials-Manager-Mich-49456/1455783200/')).toBe('MI')
    expect(slugState('https://careers.spx.com/job/Olathe-Assembler-%28C%29-Kans-66061/1452852700/')).toBe('KS')
    expect(slugState('https://careers.modine.com/job/Lexington-Final-Assembler-Lex-VA-24450/1461618200/')).toBe('VA')
    expect(slugState('https://careers.ses.com/job/Chicago-Senior-Manager-ND-60606-7205/1469024733/')).toBeNull() // 606 is Illinois
    expect(slugState('https://jobs.example.com/job/Milano-Analyst-MI-20121/1469024733/')).toBeNull()
    expect(slugState('https://careers.wipro.com/job/Bengaluru-Business-Finance-IND-560035/1382519255/')).toBeNull()
    // No ZIP code: only when the page's country field says United States.
    expect(slugState('https://jobs.arkema.com/job/Greenville-Planning-Analyst-Job-SC/1414981033/')).toBeNull()
    expect(slugState('https://jobs.arkema.com/job/Greenville-Planning-Analyst-Job-SC/1414981033/', true)).toBe('SC')
    expect(zipInState('02139', 'MA')).toBe(true)
    expect(cutStateOf('Miss', '39301')).toBe('MS')
    expect(cutStateOf('Miss', '63101')).toBe('MO')
    expect(cutStateOf('Miss', null)).toBeNull()
    expect(cutStateOf('Onta', null)).toBeNull()
  })
})

describe('Avature pages with the place in another form (2026-12-30 check)', () => {
  const page = (fields: string, body = '') => `<h2 class="banner__text__title title">Customer Service Manager</h2>${fields}
    <div class="article__content__view__field"><div class="article__content__view__field__value">${'Role details. '.repeat(40)}${body}</div></div>`
  const field = (label: string, value: string) => `<div class="article__content__view__field"><div class="article__content__view__field__label">${label}</div><div class="article__content__view__field__value">${value}</div></div>`
  it('reads ManTech\'s "ST-Place" location field', () => {
    expect(parseAvaturePage(page(field('Locations', 'DC-Joint Base Anacostia-Bolling')))).toMatchObject({ state: 'DC', city: 'Joint Base Anacostia-Bolling' })
    expect(parseAvaturePage(page(field('Locations', 'MD-Glen Burnie')))).toMatchObject({ state: 'MD', location: 'Glen Burnie, MD' })
  })
  it('reads "Work Location: City, ST, USA" in the text when there is no location field', () => {
    expect(parseAvaturePage(page(field('Job #', '34962'), '<strong>Work Location: Los Angeles, CA, USA</strong>'))).toMatchObject({ state: 'CA', city: 'Los Angeles' })
    expect(parseAvaturePage(page(field('Job #', '34962')))).toBeNull()
  })
})

describe('Taleo places with no country (2026-12-30 check)', () => {
  const page = (place: string) => {
    const items = Array.from({ length: 20 }, () => '')
    items[9] = 'Junior Sales Representative'
    items[14] = place
    return `<script>api.fillList('requisitionDescriptionInterface','descRequisition',[${items.map((x) => `'${x}'`).join(',')}]);</script>`
  }
  it('reads "State-City" and "State-City-street"', () => {
    expect(parseTaleoPage(page('Pennsylvania-Carlisle'))).toMatchObject({ state: 'PA', city: 'Carlisle', location: 'Carlisle, PA' })
    expect(parseTaleoPage(page('Texas-Dallas-5323 Harry Hines Blvd'))).toMatchObject({ state: 'TX', city: 'Dallas' })
  })
  it('still skips a foreign place and a code that is not a state name', () => {
    expect(parseTaleoPage(page('Canada-Alberta-Calgary'))).toBeNull()
    expect(parseTaleoPage(page('ON-Toronto'))).toBeNull()
  })
})

describe('SuccessFactors address fields shifted by one (Boehringer Ingelheim, 2026-12-31)', () => {
  const page = (locality: string, region: string, country: string) => `<span itemprop="title">AD/Sr AD, Marketing Portfolio</span><span itemprop="jobLocation"><span itemprop="address"><meta itemprop="addressLocality" content="${locality}"><meta itemprop="addressRegion" content="${region}"><meta itemprop="addressCountry" content="${country}"></span></span><span itemprop="description">Lead the plan.</span>`
  it('takes the state from the locality when the region is a cut "United States"', () => {
    expect(parseSuccessFactorsPage(page('Ridgefield, CT', 'Unit', 'Co'))).toMatchObject({ state: 'CT', city: 'Ridgefield', location: 'Ridgefield, CT' })
  })
  it('still skips a job abroad', () => {
    expect(parseSuccessFactorsPage(page('Bogota, DC', 'Cund', 'Co'))?.state ?? null).toBeNull()
    expect(parseSuccessFactorsPage(page('Toronto, ON', 'Unit', 'Ca'))?.state ?? null).toBeNull()
  })
})

describe('Avature job links under a portal other than /careers (Forvis, 2026-12-31)', () => {
  it('finds /experiencedcareers/JobDetail/ links', () => {
    const html = '<a href="https://forvis.avature.net/experiencedcareers/JobDetail/Charlotte-North-Carolina-United-States-Data-Insights-Leader/15782">x</a><a href="https://forvis.avature.net/experiencedcareers/SearchJobs">y</a>'
    expect(avatureJobLinks(html, 'forvis.avature.net')).toEqual(['https://forvis.avature.net/experiencedcareers/JobDetail/Charlotte-North-Carolina-United-States-Data-Insights-Leader/15782'])
  })
})

describe('Avature page with an og:title and "Advertised Location" (Forvis, 2026-12-31)', () => {
  const page = `<meta property="og:title" content="Benefits &amp; Retirement Director" /><title data-au="ag-title-21">Benefits &amp; Retirement Director - Atlanta, Georgia, United States - 15846 - Forvis Mazars</title>
<div class="article__content__view__field"><div class="article__content__view__field__label">Advertised Location</div><div class="article__content__view__field__value">US-GA-Atlanta, US-MO-Kansas City, US-NC-Charlotte</div></div>
<div class="article__content__view__field"><div class="article__content__view__field__value">${'Lead the benefits strategy. '.repeat(30)}</div></div>`
  it('takes the title from og:title and the first US place', () => {
    expect(parseAvaturePage(page)).toMatchObject({ title: 'Benefits & Retirement Director', state: 'GA', city: 'Atlanta', location: 'Atlanta, GA' })
  })
})

describe('Avature places outside the labelled fields (EA, ManTech, 2027-01-02)', () => {
  const field = (label: string, value: string) => `<div class="article__content__view__field"><div class="article__content__view__field__label">${label}</div><div class="article__content__view__field__value">${value}</div></div>`
  const body = field('', 'Test the game. '.repeat(40))
  it('reads a "Locations: town, state, United States of America" line when there is no location field', () => {
    const page = `<h2 class="banner__text__title">Sr QA Tester</h2><div><strong>Locations</strong>: Orlando, Florida, United States of America&nbsp; <br></div>${field('Role ID', '216952')}${body}`
    expect(parseAvaturePage(page)).toMatchObject({ title: 'Sr QA Tester', state: 'FL', city: 'Orlando', location: 'Orlando, FL' })
    expect(parseAvaturePage(page.replace('Orlando, Florida, United States of America', 'Vancouver, British Columbia, Canada'))).toBeNull()
  })
  it('keeps a US-only employer\'s remote job as Remote, United States', () => {
    const page = `<h2 class="banner__text__title">Heavy Equipment Mechanic</h2>${field('Locations', 'Remote Work')}${body}`
    expect(parseAvaturePage(page)).toBeNull()
    expect(parseAvaturePage(page, { remoteUs: true })).toMatchObject({ location: 'Remote, United States', state: null, city: null })
    expect(parseAvaturePage(page.replace('Remote Work', 'Kuwait City'), { remoteUs: true })).toBeNull()
  })
})

describe('SuccessFactors pages without address fields (2027-01-02)', () => {
  it('reads the state from a link with an Austin IRS ZIP (733xx)', () => {
    expect(slugState('https://jobs.bcm.edu/job/Austin-TCH-Anesthesiology-%28Assistant-Professor%29-TX-73301/1396396400/')).toBe('TX')
  })
  it('trusts a US-only employer\'s link when its ZIP is another state\'s', () => {
    const u = 'https://careers.admabiologics.com/job/Dallas-Physician-Substitute-LPN%2C-RN%2C-Paramedic-or-EMT-A-TX-30157/1444780500/'
    expect(slugState(u)).toBeNull()
    expect(slugState(u, false, true)).toBe('TX')
    expect(slugState('https://jobs.lear.com/job/Valladolid-Software-Engineer-VA-47195/1437846133/')).toBeNull()
  })
  it('reads a streetAddress of "CO, US"', () => {
    const page = '<span itemprop="title">Window Technician</span><span itemprop="jobLocation"><span itemprop="address"><meta itemprop="streetAddress" content="CO, US"></span></span>'
    expect(successFactorsPlace(page, 'https://jobs.jeld-wen.com/job/Window-Technician/1396948300/')).toMatchObject({ state: 'CO' })
  })
  it('takes the title and text when the page marks neither (Cemex)', () => {
    const page = '<title>Driver Ready Mix Job Details | Cemex</title><span class="joblayouttoken-label">Job Description:&nbsp;</span>\n<span class="rtltextaligneligible"><div><b>Company Overview</b> Drive a ready-mix truck.</div></span>'
    expect(parseSuccessFactorsPage(page)).toMatchObject({ title: 'Driver Ready Mix' })
    expect(parseSuccessFactorsPage(page)!.description).toContain('Drive a ready-mix truck')
  })
})
