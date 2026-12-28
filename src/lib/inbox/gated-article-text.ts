// Pure helpers for finding a gated article from a screenshot or a link: matching headlines, reading a headline out of an address,
// and writing down what is known when the full text cannot be read. No I/O; the lookups are in gated-article.ts.

/** What we have to go on: a headline, and whatever the screenshot shows. */
export interface ArticleLead {
  headline: string
  publisher: string | null
  /** The text and chart figures visible in the screenshot, or null when all we have is a link. */
  shown: string | null
  url?: string | null
}

export interface FoundArticle {
  title: string
  publisher: string | null
  /** The article's address (the publisher's own when a feed gave it), or null when it was not found. */
  url: string | null
  /** The article, or what is known about it (see partialText). */
  text: string
  /** True only when the article itself was read. */
  full: boolean
  image: string | null
}

const words = (s: string): string[] =>
  s.toLowerCase().replace(/['’‘`]/g, '').replace(/&amp;/g, '&').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)

/** Fewer words than this could be anyone's headline ("Layoffs continue"), so it is never matched. */
const MIN_HEADLINE_WORDS = 4

/** Whether two headlines are the same story's: nearly the same words. A related story by another outlet does not pass. */
export function sameHeadline(a: string, b: string): boolean {
  const x = new Set(words(a))
  const y = new Set(words(b))
  if (Math.min(x.size, y.size) < MIN_HEADLINE_WORDS) return false
  const shared = [...x].filter((w) => y.has(w)).length
  return shared / (x.size + y.size - shared) >= 0.8
}

/**
 * The headline as the news searches match it best: straight quotes, and again with no punctuation. Bing finds different copies
 * for each, and often none for the curly quotes a headline is printed with.
 */
export const searchForms = (headline: string): string[] => [...new Set([headline.replace(/[’‘]/g, "'").replace(/[“”]/g, '"'), words(headline).join(' ')])]

export const canSearch = (headline: string): boolean => new Set(words(headline)).size >= MIN_HEADLINE_WORDS

/** The headline in an article's address ("/tech/ai/ais-impact-on-jobs-is-becoming-clearer-14191e1a"), or null. */
export function headlineFromUrl(url: string): string | null {
  let parts: string[]
  try {
    parts = new URL(url).pathname.split('/').map((p) => decodeURIComponent(p).replace(/\.\w{2,5}$/, ''))
  } catch {
    return null
  }
  const slug = parts.sort((a, b) => b.split(/[-_]/).length - a.split(/[-_]/).length)[0] ?? ''
  const tokens = slug.split(/[-_]/).filter(Boolean)
  // The id a publisher adds at the end: hex or digits with at least one digit in it.
  while (tokens.length && /^(?=.*\d)[0-9a-f]{6,}$/i.test(tokens[tokens.length - 1])) tokens.pop()
  const headline = tokens.join(' ')
  return canSearch(headline) ? headline : null
}

/** What is known about an article nobody could open, each part labelled with where it came from. */
export function partialText(p: { publisher: string | null; shown: string | null; description: string | null; points: string[] }): string | null {
  const parts = [
    p.shown?.trim() && `What the screenshot shows:\n${p.shown.trim()}`,
    p.description?.trim() && `Its short description in the news listings: ${p.description.trim()}`,
    p.points.length > 0 && `What public summaries of this article say:\n${p.points.map((x) => `- ${x}`).join('\n')}`,
  ].filter(Boolean)
  if (!parts.length) return null
  return [`[Partial: the full article${p.publisher ? ` from ${p.publisher}` : ''} is gated and was not read. Only the following is known.]`, ...parts].join('\n\n')
}

/** The first JSON object in a model's reply, or null. */
export function jsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{')
  for (let end = text.lastIndexOf('}'); start >= 0 && end > start; end = text.lastIndexOf('}', end - 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
    } catch { /* a brace in trailing prose: try a shorter piece */ }
  }
  return null
}

export const urlKey = (u: string): string => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase()
