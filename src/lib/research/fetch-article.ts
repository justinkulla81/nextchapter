import 'server-only'
import { safeFetch } from '@/lib/http/safe-fetch'
import * as cheerio from 'cheerio'
import { pdfText } from './pdf-text'

export interface FetchArticleResult {
  status: 'success' | 'fetch_failed' | 'parse_failed'
  title: string | null
  text: string | null
  // og:image, when the page declares one — best-effort only, same spirit as
  // title falling back to <title> above. Extracted even on a parse_failed
  // (paywall-looking) page, since the page still legitimately served its
  // own preview image before the wall kicked in.
  image: string | null
  error: string | null
  /** The publisher's own address, when the page read was a syndicated copy (MSN). */
  sourceUrl?: string | null
}

const MAX_TEXT_LENGTH = 12000
const MIN_REAL_ARTICLE_LENGTH = 200
const MAX_PDF_BYTES = 15_000_000

// Reuses the same login-wall heuristic as fetch-job-posting.ts — a page can
// 200 and still hand back a sign-in/paywall screen instead of the article.
const LOGIN_WALL_PATTERNS = [
  /sign in to/i,
  /log in to/i,
  /subscribe to (continue|read)/i,
  /create an account to/i,
  /verify you.{0,3}re (a )?human/i,
  /enable javascript/i,
  /are you a robot/i,
  /captcha/i,
]

function looksLikePaywall(text: string): boolean {
  if (text.length < MIN_REAL_ARTICLE_LENGTH) return true
  return LOGIN_WALL_PATTERNS.some((pattern) => pattern.test(text))
}

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
}

/** The article id and locale in an MSN address ("msn.com/en-us/news/other/some-title/ar-AA2ku6UY"), or null. */
export function msnArticle(url: string): { locale: string; id: string } | null {
  const m = url.match(/^https?:\/\/(?:www\.)?msn\.com\/([a-z]{2}-[a-z]{2})\/.*\/ar-([A-Za-z0-9]+)/)
  return m ? { locale: m[1], id: m[2] } : null
}

/**
 * MSN carries licensed full copies of articles from paywalled outlets, but its pages load the text by script. This reads the
 * text the page itself loads. Null when that fails, and the page is then read like any other.
 */
async function fetchMsn(ref: { locale: string; id: string }, maxChars: number, timeoutMs: number): Promise<FetchArticleResult | null> {
  try {
    const res = await safeFetch(`https://assets.msn.com/content/view/v2/Detail/${ref.locale}/${ref.id}`, { signal: AbortSignal.timeout(timeoutMs), headers: BROWSER_HEADERS })
    if (!res.ok) return null
    const d = (await res.json()) as { title?: unknown; body?: unknown; sourceHref?: unknown }
    if (typeof d.body !== 'string') return null
    const $ = cheerio.load(d.body.replace(/<\/(p|h\d|li|div)>/gi, ' $&'))
    $('script, style, noscript').remove()
    const text = $('body').text().replace(/\s+/g, ' ').trim().slice(0, maxChars)
    if (text.length < MIN_REAL_ARTICLE_LENGTH) return null
    const source = typeof d.sourceHref === 'string' && /^https?:\/\//.test(d.sourceHref) ? d.sourceHref.replace(/[?#].*$/, '') : null
    return { status: 'success', title: typeof d.title === 'string' ? d.title.trim() : null, text, image: null, error: null, sourceUrl: source }
  } catch {
    return null
  }
}

export async function fetchArticle(
  url: string,
  opts: { maxChars?: number; timeoutMs?: number } = {},
): Promise<FetchArticleResult> {
  const { maxChars = MAX_TEXT_LENGTH, timeoutMs = 8000 } = opts
  const msn = msnArticle(url)
  const copy = msn && (await fetchMsn(msn, maxChars, timeoutMs))
  if (copy) return copy
  let html: string
  try {
    const response = await safeFetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: BROWSER_HEADERS,
    })
    if (!response.ok) {
      return {
        status: 'fetch_failed',
        title: null,
        text: null,
        image: null,
        error: `Request failed with status ${response.status}.`,
      }
    }
    // A link straight to a PDF (a paper, a report): read its text, not its bytes as if they were a page.
    if (/application\/pdf/i.test(response.headers.get('content-type') ?? '')) {
      if (Number(response.headers.get('content-length') ?? 0) > MAX_PDF_BYTES) {
        return { status: 'fetch_failed', title: null, text: null, image: null, error: 'The PDF is too large to read.' }
      }
      const text = await pdfText(new Uint8Array(await response.arrayBuffer()), maxChars).catch(() => null)
      return text
        ? { status: 'success', title: null, text, image: null, error: null }
        : { status: 'parse_failed', title: null, text: null, image: null, error: 'No readable text found in the PDF.' }
    }
    html = await response.text()
  } catch (error) {
    return {
      status: 'fetch_failed',
      title: null,
      text: null,
      image: null,
      error: error instanceof Error ? error.message : 'Failed to fetch the URL.',
    }
  }

  try {
    const $ = cheerio.load(html)
    const title = $('meta[property="og:title"]').attr('content')?.trim() || $('title').text().trim() || null
    const image = $('meta[property="og:image"]').attr('content')?.trim() || null
    $('script, style, noscript').remove()
    const text = $('body').text().replace(/\s+/g, ' ').trim().slice(0, maxChars)

    if (!text) {
      return { status: 'parse_failed', title, text: null, image, error: 'No readable text found on the page.' }
    }

    if (looksLikePaywall(text)) {
      return {
        status: 'parse_failed',
        title,
        text: null,
        image,
        error: 'This page looks like a paywall or sign-in screen rather than the article itself — could not fetch full content.',
      }
    }

    return { status: 'success', title, text, image, error: null }
  } catch (error) {
    return {
      status: 'parse_failed',
      title: null,
      text: null,
      image: null,
      error: error instanceof Error ? error.message : 'Failed to parse the page content.',
    }
  }
}
