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

/** A SuccessFactors RMK job page, as a posting; null when the page has no title or is outside the US. */
export function parseSuccessFactorsPage(page: string): FeedPosting | null {
  const title = itemprop(page, 'title')
  const text = (title?.content ?? htmlToText(title?.inner ?? '')).replace(/\s+/g, ' ').trim()
  if (!text) return null
  const country = itemprop(page, 'addressCountry')?.content?.trim().toUpperCase() ?? ''
  if (country && !['US', 'USA', 'UNITED STATES'].includes(country)) return null
  const region = itemprop(page, 'addressRegion')?.content ?? null
  const state = stateCodeOf(region)
  const city = (itemprop(page, 'addressLocality')?.content ?? '').trim()
  return {
    title: decodeEntities(text),
    employer: '',
    location: [city, state ?? region].filter(Boolean).join(', ') || null,
    state,
    city: city && state ? city : null,
    description: htmlToText(itemprop(page, 'description')?.inner ?? ''),
    postedAt: dateOf(itemprop(page, 'datePosted')?.content),
    employmentType: null,
    salaryMin: null,
    salaryMax: null,
  }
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
  let state: string | null
  let city: string
  if (/^(united states|usa|us)$/i.test(parts[0] ?? '')) {
    state = stateCodeOf(parts[1])
    city = parts.slice(2).join('-').trim()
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
export function parseAvaturePage(page: string): FeedPosting | null {
  const h = /<h2 class="banner__text__title[^"]*"[^>]*>([\s\S]*?)<\/h2>/.exec(page) ?? /<title>([\s\S]*?)<\/title>/.exec(page)
  const title = htmlToText(h?.[1] ?? '').replace(/\s*[-|]\s*[^-|]*$/, (s) => (h && h[0].startsWith('<title') ? '' : s)).trim()
  if (!title) return null
  const fields = avatureFields(page)
  const locField = fields.find((f) => /^locations?(\(s\))?$/i.test(f.label))?.text ?? ''
  const first = locField.split(/\s*[;|\n]\s*/)[0]
  const bits = first.split(',').map((x) => x.trim()).filter(Boolean)
  const usWord = bits.some((b) => /^(united states|usa|us)$/i.test(b))
  const state = bits.map(stateCodeOf).find(Boolean) ?? null
  if (!state && !usWord) return null
  const city = bits[0] && !stateCodeOf(bits[0]) ? bits[0] : ''
  const desc = [...fields].filter((f) => !f.label || f.text.length > 400).sort((a, b) => b.text.length - a.text.length)[0]
  return {
    title: decodeEntities(title),
    employer: '',
    location: [city, state].filter(Boolean).join(', ') || null,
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
      if (p.hostname.toLowerCase() === host && /\/careers\/JobDetail\/[^/]+\/\d+\/?$/i.test(p.pathname)) out.add(`https://${host}${p.pathname.replace(/\/$/, '')}`)
    } catch { /* not a link */ }
  }
  for (const m of page.matchAll(/href="([^"]*\/careers\/JobDetail\/[^"]+)"/gi)) add(decodeEntities(m[1]))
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
