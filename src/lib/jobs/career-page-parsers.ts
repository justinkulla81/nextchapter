// Job-page parsers for career sites whose pages carry no JobPosting JSON-LD (2026-12-20). Pure: no database, no network.
//   - SuccessFactors Recruiting Marketing (RMK) pages: schema.org microdata (itemprop="title", "description", address parts).
//   - Oracle Taleo Enterprise career sections (jobdetail.ftl): the requisition array the page hands its own script.
//   - Avature portals (careers/JobDetail): labelled field blocks.
import { decodeEntities, htmlToText, type FeedPosting } from '@/lib/jobs/gov-feed-core'
import { US_STATES } from '@/lib/constants/us-states'

const STATE_BY_NAME = new Map(US_STATES.map((s) => [s.name.toLowerCase(), s.code]))
const STATE_CODES = new Set(US_STATES.map((s) => s.code))

/** A US state code from a code or a name ("TX", "Texas"), else null. */
export function stateCodeOf(s: string | null | undefined): string | null {
  const t = (s ?? '').trim()
  if (STATE_CODES.has(t.toUpperCase()) && t.length === 2) return t.toUpperCase()
  return STATE_BY_NAME.get(t.toLowerCase()) ?? null
}

/** The inner HTML of the element that opens at `start` (its tag name), balancing nested tags of the same name. */
function innerOf(page: string, start: number, tag: string): string {
  const open = page.indexOf('>', start) + 1
  if (open <= 0) return ''
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi')
  re.lastIndex = open
  let depth = 1
  for (let m = re.exec(page); m; m = re.exec(page)) {
    depth += m[1] ? -1 : 1
    if (depth === 0) return page.slice(open, m.index)
  }
  return page.slice(open)
}

function itemprop(page: string, name: string): { content: string | null; inner: string } | null {
  const m = new RegExp(`<(\\w+)[^>]*\\bitemprop="${name}"[^>]*>`, 'i').exec(page)
  if (!m) return null
  const content = /\bcontent="([^"]*)"/i.exec(m[0])
  return { content: content ? decodeEntities(content[1]) : null, inner: innerOf(page, m.index, m[1]) }
}

const dateOf = (s: string | null | undefined): Date | null => {
  if (!s) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

/** The job text: the longest itemprop="description" element (on some sites the first one is an empty wrapper). */
function sfDescription(page: string): string {
  let best = ''
  const re = /<(\w+)[^>]*\bitemprop="description"[^>]*>/gi
  for (let m = re.exec(page); m; m = re.exec(page)) {
    const text = htmlToText(innerOf(page, m.index, m[1]))
    if (text.length > best.length) best = text
  }
  if (best) return best
  // Cemex (2027-01-02) marks no description: the text is the value after its "Job Description:" label.
  const label = /joblayouttoken-label"[^>]*>\s*Job Description:?[^<]*<\/span>\s*/i.exec(page)
  const value = label ? /<span[^>]*>/.exec(page.slice(label.index + label[0].length, label.index + label[0].length + 200)) : null
  return label && value ? htmlToText(innerOf(page, label.index + label[0].length + value.index, 'span')) : ''
}

/** A SuccessFactors RMK job page, as a posting; null when the page has no title or is outside the US. */
export function parseSuccessFactorsPage(page: string): FeedPosting | null {
  const title = itemprop(page, 'title')
  // Cemex (2027-01-02) marks no title: its page title is "Driver Ready Mix Job Details | Cemex".
  const pageTitle = /<title>\s*([\s\S]{2,200}?)\s+Job Details\s*\|/.exec(page)?.[1] ?? ''
  const text = (title?.content ?? (title ? htmlToText(title.inner) : decodeEntities(pageTitle))).replace(/\s+/g, ' ').trim()
  if (!text) return null
  const country = itemprop(page, 'addressCountry')?.content?.trim().toUpperCase() ?? ''
  const region = itemprop(page, 'addressRegion')?.content ?? null
  const zip = (itemprop(page, 'postalCode')?.content ?? '').trim()
  // Some sites cut the region to four letters ("Geor") and the country to two ("Un", and "Ca" on a job in Canton, Ohio).
  // Fields shifted by one (Boehringer Ingelheim, 2026-12-31): the locality holds "Ridgefield, CT", the region a cut "United States"
  // ("Unit") and the country a cut state ("Co"). The country is taken from the region, the state from the locality.
  const shifted = /^unit(ed)?\b/i.test((region ?? '').trim()) ? /^(.+?),\s*([A-Z]{2})$/.exec((itemprop(page, 'addressLocality')?.content ?? '').trim()) : null
  const shiftedState = shifted && STATE_CODES.has(shifted[2]) ? shifted[2] : null
  const state = shiftedState ?? stateCodeOf(region) ?? cutStateOf(region ?? '', zip)
  const geo = decodeEntities(/class="jobGeoLocation"[^>]*>([^<]*)/.exec(page)?.[1] ?? '').trim()
  if (country && !shiftedState && !['US', 'USA', 'UNITED STATES'].includes(country)) {
    // A cut country is taken as American only when the job's own address says so: a state with that state's ZIP code, or
    // "United States" in the location line.
    const cut = country.length === 2 && !!state && (zipInState(zip, state) || /\b(united states|usa)\b/i.test(geo))
    if (!cut) return null
  }
  // "Calhoun, Georgia, United States, 30701": the town, when the line names the same state.
  const geoBits = geo.split(',').map((x) => x.trim())
  const city = (shiftedState && shifted ? shifted[1].trim() : '') || (itemprop(page, 'addressLocality')?.content ?? '').trim() || (state && geoBits.length > 1 && stateCodeOf(geoBits[1]) === state ? geoBits[0] : '')
  return {
    title: decodeEntities(text),
    employer: '',
    location: [city, state ?? region].filter(Boolean).join(', ') || null,
    state,
    city: city && state ? city : null,
    description: sfDescription(page),
    postedAt: dateOf(itemprop(page, 'datePosted')?.content),
    employmentType: null,
    salaryMin: null,
    salaryMax: null,
  }
}

// The first three digits of the ZIP codes each state uses, so a state code read from a page address ("…-CA-92037/") is
// taken only when its ZIP code belongs to that state (Milan's "-MI-20121" is not Michigan).
const ZIP3: Record<string, [number, number][]> = {
  AL: [[350, 369]], AK: [[995, 999]], AZ: [[850, 865]], AR: [[716, 729]], CA: [[900, 961]], CO: [[800, 816]], CT: [[60, 69]],
  DE: [[197, 199]], DC: [[200, 205], [569, 569]], FL: [[320, 349]], GA: [[300, 319], [398, 399]], HI: [[967, 968]], ID: [[832, 838]],
  IL: [[600, 629]], IN: [[460, 479]], IA: [[500, 528]], KS: [[660, 679]], KY: [[400, 427]], LA: [[700, 714]], ME: [[39, 49]],
  MD: [[206, 219]], MA: [[10, 27], [55, 55]], MI: [[480, 499]], MN: [[550, 567]], MS: [[386, 397]], MO: [[630, 658]], MT: [[590, 599]],
  NE: [[680, 693]], NV: [[889, 898]], NH: [[30, 38]], NJ: [[70, 89]], NM: [[870, 884]], NY: [[100, 149], [5, 5], [63, 63]],
  NC: [[270, 289]], ND: [[580, 588]], OH: [[430, 459]], OK: [[730, 749]], OR: [[970, 979]], PA: [[150, 196]], RI: [[28, 29]],
  SC: [[290, 299]], SD: [[570, 577]], TN: [[370, 385]], TX: [[733, 733], [750, 799], [885, 885]], UT: [[840, 847]], VT: [[50, 59]],
  VA: [[201, 201], [220, 246]], WA: [[980, 994]], WV: [[247, 268]], WI: [[530, 549]], WY: [[820, 831]], PR: [[6, 9]],
}

export function zipInState(zip: string, state: string): boolean {
  const z = Number(zip.slice(0, 3))
  return /^\d{5}$/.test(zip) && (ZIP3[state] ?? []).some(([a, b]) => z >= a && z <= b)
}

/** The state that ends a SuccessFactors job address: "-CA-92037/1417498500/", or the first four letters of the state's name
 * ("-Mich-49456/", "-Hawa-96732/"). With a ZIP code the state is taken only when the code is that state's; without one
 * ("-Job-SC/", "-Virg/") only when the page's own country field says United States. */
export function slugState(url: string, saysUs = false, usOnly = false): string | null {
  const m = /-([A-Z]{2}|[A-Z][a-z]{3})(?:-(\d{5})(?:-\d{4})?)?\/\d+\/?(?:[?#].*)?$/.exec(url)
  if (!m || (!m[2] && !saysUs && !usOnly)) return null
  // A US-only employer's link is trusted even when its ZIP code is another state's (ADMA Biologics: "Dallas ... -TX-30157").
  if (m[1].length === 2) return stateCodeOf(m[1]) === m[1] && (!m[2] || usOnly || zipInState(m[2], m[1])) ? m[1] : null
  return cutStateOf(m[1], m[2] ?? null)
}

/** A state name cut to its first four letters ("Geor", "Mich", "Virg"): the one state it can be, checked against the ZIP code when
 * there is one ("Miss" is Mississippi or Missouri until the code says which). */
export function cutStateOf(cut: string, zip: string | null): string | null {
  if (!/^[A-Z][a-z]{3}$/.test(cut)) return null
  const codes = US_STATES.filter((st) => st.name.slice(0, 4) === cut).map((st) => st.code)
  const fit = zip ? codes.filter((c) => zipInState(zip, c)) : codes
  return fit.length === 1 ? fit[0] : null
}

/** A SuccessFactors page's place when its markup has none: the labelled fields ("Posting City", "Job Country", "State/Province")
 * and the state and ZIP code that end the page address ("/job/LA-JOLLA-Area-Supervisor-CA-92037/1417498500/"). */
export function successFactorsPlace(page: string, url: string, usOnly = false): { location: string; state: string; city: string } | null {
  const fields = new Map<string, string>()
  for (const m of page.matchAll(/joblayouttoken-label"[^>]*>([^<]*)<\/span>\s*<span[^>]*>([^<]*)<\/span>/g)) {
    const label = decodeEntities(m[1]).replace(/:\s*$/, '').trim().toLowerCase()
    if (!fields.has(label)) fields.set(label, decodeEntities(m[2]).trim())
  }
  const field = (re: RegExp) => [...fields].find(([k, v]) => re.test(k) && v)?.[1] ?? ''
  const country = field(/country/)
  if (country && !/^(us|usa|united states( of america)?)$/i.test(country)) return null
  // Jeld-Wen (2027-01-02): the address is only a streetAddress of "CO, US".
  const street = /^([A-Z]{2}),\s*US$/.exec((itemprop(page, 'streetAddress')?.content ?? '').trim())?.[1] ?? null
  const state = stateCodeOf(field(/state|province|region/)) ?? slugState(url, /^(us|usa|united states( of america)?)$/i.test(country), usOnly)
    ?? (street && STATE_CODES.has(street) ? street : null)
  if (!state) return null
  // "Job Location (Short): Meridian, MS, 39301", "Job Posting Location: Rockbridge, VA": the town before the state.
  const loc = /^([A-Z][A-Za-z .'-]{1,40}),\s*([A-Z]{2})\b/.exec(field(/location/))
  const city = field(/city|town/) || (loc && loc[2] === state ? loc[1].trim() : '')
  return { location: [city, state].filter(Boolean).join(', '), state, city }
}

/** A state from its full name only ("Pennsylvania", not "PA"): a Taleo place that starts with one, with no country before it. */
const STATE_BY_FULL_NAME = (name: string): string | null => {
  const code = stateCodeOf(name.trim())
  return code && name.trim().length > 2 ? code : null
}

/** The items of Taleo's `api.fillList('requisitionDescriptionInterface','descRequisition',[...])` array. */
function taleoItems(page: string): string[] | null {
  const m = /(?:\w+\.)?fillList\(\s*'requisitionDescriptionInterface'\s*,\s*'descRequisition'\s*,\s*\[([\s\S]*?)\]\s*\)/.exec(page)
  if (!m) return null
  return [...m[1].matchAll(/'((?:\\'|[^'])*)'/g)].map((x) => x[1].replace(/\\'/g, "'"))
}

const unTaleo = (s: string) => { try { return decodeURIComponent(s.replace(/^!\*!/, '')) } catch { return s.replace(/^!\*!/, '') } }

/** A Taleo Enterprise job page, as a posting; null when it carries no requisition or no US place. */
export function parseTaleoPage(page: string, homeState: string | null = null): FeedPosting | null {
  const items = taleoItems(page)
  if (!items || items.length < 16) return null
  const title = decodeEntities(items[9] ?? '').trim()
  if (!title) return null
  const description = htmlToText(items.filter((x) => x.startsWith('!*!')).map(unTaleo).join('\n'))
  // "United States-Texas-Dallas" (the primary location), several joined with commas.
  const loc = (items.find((x, i) => i >= 13 && /^(?:United States|USA|US)\s*-\s*[A-Za-z .]+/i.test(x)) ?? '').split(',')[0].trim()
  const parts = loc.split('-').map((p) => p.trim())
  // Sites whose places leave out the country: "Pennsylvania-Carlisle" (D.R. Horton), "Texas-Dallas-5323 Harry Hines Blvd" (UT Southwestern).
  const stateFirst = loc ? null : items.find((x, i) => i >= 13 && /^[A-Z][A-Za-z .]+\s*-\s*\S/.test(x) && !!STATE_BY_FULL_NAME(x.split('-')[0]))
  let state: string | null
  let city: string
  if (/^(united states|usa|us)$/i.test(parts[0] ?? '')) {
    state = stateCodeOf(parts[1])
    city = parts.slice(2).join('-').trim()
  } else if (stateFirst) {
    const bits = stateFirst.split(',')[0].split('-').map((p) => p.trim())
    state = STATE_BY_FULL_NAME(bits[0])
    city = bits[1] && !/\d/.test(bits[1]) ? bits[1] : ''
  } else if (homeState && !loc) {
    // Sections whose location field is the campus or town alone ("Colorado Springs"): a one-state employer's home state.
    state = homeState
    city = ''
  } else return null
  const type = items.find((x) => /^(full[- ]time|part[- ]time)$/i.test(x)) ?? ''
  const posted = items.find((x) => /^[A-Z][a-z]{2} \d{1,2}, \d{4}/.test(x))
  return {
    title,
    employer: '',
    location: [city, state].filter(Boolean).join(', ') || null,
    state,
    city: city && state ? city : null,
    description,
    postedAt: dateOf(posted?.replace(/,\s*(\d{1,2}:\d{2}:\d{2}\s*[AP]M)$/, ' $1')),
    employmentType: /^full/i.test(type) ? 'full_time' : /^part/i.test(type) ? 'part_time' : null,
    salaryMin: null,
    salaryMax: null,
  }
}

/** Avature's labelled fields ("Location(s)", "Job Number", the description block), label -> text. */
function avatureFields(page: string): { label: string; text: string; html: string }[] {
  const out: { label: string; text: string; html: string }[] = []
  const re = /<div class="article__content__view__field\b[^"]*"[^>]*>/g
  for (let m = re.exec(page); m; m = re.exec(page)) {
    const inner = innerOf(page, m.index, 'div')
    const label = /class="article__content__view__field__label"[^>]*>([\s\S]*?)<\/div>/.exec(inner)
    const value = /class="article__content__view__field__value"[^>]*>/.exec(inner)
    const html = value ? innerOf(inner, value.index, 'div') : inner
    out.push({ label: label ? htmlToText(label[1]).trim() : '', text: htmlToText(html).trim(), html })
  }
  return out
}

/** An Avature job page, as a posting; null when it has no title or no US place. */
export function parseAvaturePage(page: string, opts: { remoteUs?: boolean } = {}): FeedPosting | null {
  // Forvis (2026-12-31) has no banner heading and a <title data-au="..."> that adds the place and id: its og:title is the bare title.
  const h = /<h2 class="banner__text__title[^"]*"[^>]*>([\s\S]*?)<\/h2>/.exec(page) ?? /<meta property="og:title" content="([^"]+)"/.exec(page) ?? /<title[^>]*>([\s\S]*?)<\/title>/.exec(page)
  const title = htmlToText(h?.[1] ?? '').replace(/\s*[-|]\s*[^-|]*$/, (s) => (h && h[0].startsWith('<title') ? '' : s)).trim()
  if (!title) return null
  const fields = avatureFields(page)
  const locField = fields.find((f) => /^(advertised )?locations?(\(s\))?$/i.test(f.label))?.text ?? ''
  // Forvis: "US-GA-Atlanta, US-MO-Kansas City, ..." (several places, comma-separated).
  const first = locField.split(/^US-[A-Z]{2}-/.test(locField) ? /\s*[;|\n,]\s*/ : /\s*[;|\n]\s*/)[0].replace(/^US-(?=[A-Z]{2}-)/, '')
  // ManTech: "DC-Joint Base Anacostia-Bolling", "VA-Herndon" (state code, a hyphen, the place).
  const coded = /^([A-Z]{2})-\s*(.+)$/.exec(first)
  // UCLA Health has no location field; its text says "Work Location: Los Angeles, CA, USA".
  const pageText = locField ? '' : htmlToText(page.slice(0, 200_000))
  const said = locField ? null : /\bLocation:\s*([A-Z][A-Za-z .'-]{1,40}),\s*([A-Z]{2})\b/.exec(pageText)
  // Electronic Arts (2027-01-02): no location field; a "Locations: Orlando, Florida, United States of America" line in the page.
  const line = locField || said ? '' : (/\bLocations?\s*:\s*([A-Z][^\n;|]{2,120})/.exec(pageText)?.[1] ?? '').replace(/\u00a0/g, ' ').trim()
  const bits = coded && stateCodeOf(coded[1]) ? [coded[2].trim(), coded[1]] : said ? [said[1].trim(), said[2]] : (first || line).split(',').map((x) => x.trim()).filter(Boolean)
  const usWord = bits.some((b) => /^(united states( of america)?|usa|us)$/i.test(b))
  const state = bits.map(stateCodeOf).find(Boolean) ?? null
  // A US-only employer's remote job ("Remote Work"): the country is the employer's, with no state.
  const remote = !state && !usWord && !!opts.remoteUs && /^remote\b/i.test((first || line).trim())
  if (!state && !usWord && !remote) return null
  const city = bits[0] && !stateCodeOf(bits[0]) && !remote ? bits[0] : ''
  const desc = [...fields].filter((f) => !f.label || f.text.length > 400).sort((a, b) => b.text.length - a.text.length)[0]
  return {
    title: decodeEntities(title),
    employer: '',
    location: remote ? 'Remote, United States' : [city, state].filter(Boolean).join(', ') || null,
    state,
    city: city && state ? city : null,
    description: desc?.text ?? '',
    postedAt: null,
    employmentType: /\bpart[- ]time\b/i.test(page.slice(0, 40000)) && !/\bfull[- ]time\b/i.test(page.slice(0, 40000)) ? 'part_time' : null,
    salaryMin: null,
    salaryMax: null,
  }
}

/** Job links on an Avature search page (direct hrefs and share links), on its host. */
export function avatureJobLinks(page: string, host: string): string[] {
  const out = new Set<string>()
  const add = (u: string) => {
    try {
      const p = new URL(u)
      if (p.hostname.toLowerCase() === host && /\/[a-z]*careers\/JobDetail\/[^/]+\/\d+\/?$/i.test(p.pathname)) out.add(`https://${host}${p.pathname.replace(/\/$/, '')}`)
    } catch { /* not a link */ }
  }
  for (const m of page.matchAll(/href="([^"]*\/[a-z]*careers\/JobDetail\/[^"]+)"/gi)) add(decodeEntities(m[1]))
  for (const m of page.matchAll(/(https?%3A%2F%2F[^"&]*JobDetail[^"&]*)/gi)) { try { add(decodeURIComponent(m[1])) } catch { /* skip */ } }
  return [...out]
}

/**
 * The first US place a job page names in its text, for pages whose structured data has none: "Atlanta, Georgia, United States"
 * (Avature's location list), or SuccessFactors' location field ("Brockton, MA, US").
 */
export function firstUsPlace(page: string): { location: string; state: string; city: string } | null {
  const sf = /data-careersite-propertyid="location"[^>]*>\s*([^<]+)</i.exec(page)
  const candidates: string[] = sf ? [decodeEntities(sf[1])] : []
  for (const m of page.matchAll(/>\s*([A-Z][A-Za-z .'-]{1,40}),\s*([A-Z][A-Za-z ]{1,30}),\s*(?:United States|USA|US)\s*</g)) {
    candidates.push(`${m[1]}, ${m[2]}`)
    if (candidates.length > 3) break
  }
  for (const c of candidates) {
    const bits = c.split(',').map((x) => x.trim()).filter(Boolean)
    if (bits.length > 1 && /^(us|usa|united states)$/i.test(bits[bits.length - 1])) bits.pop()
    const state = stateCodeOf(bits[bits.length - 1])
    if (state && bits.length >= 2) return { location: `${bits[0]}, ${state}`, state, city: bits[0] }
  }
  return null
}
