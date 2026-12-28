import 'server-only'
import * as cheerio from 'cheerio'
import { extractEmailBody, findImageParts, findPdfParts, getAttachmentFilenames, type GmailMessage as GmailFullMessage } from './gmail-body'
import { googleErrorReason } from './error-reason'

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'

// Google Alerts always come from this address — scoping the sweep to it
// keeps the inbox usable for anything else that might land there and
// avoids ingesting unrelated mail.
const ALERT_SENDER_QUERY = 'is:unread from:googlealerts-noreply@google.com'

export interface GmailMessageSummary {
  id: string
}

export async function listAlertMessages(accessToken: string): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({ q: ALERT_SENDER_QUERY, maxResults: '25' })
  const response = await fetch(`${GMAIL_API_BASE}/messages?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    throw new Error(`Gmail message list failed: ${response.status} ${await response.text()}`)
  }
  const data = (await response.json()) as { messages?: { id: string }[] }
  return data.messages ?? []
}

/**
 * Newsletters from the senders in `senderQuery` (a Gmail search such as
 * "from:(newsletter@example.com OR news@example.org)") from the last few days,
 * newest first, read or not: an issue opened before the sweep runs still counts.
 * The caller remembers which it has handled (see NewsletterMessage).
 */
export async function listNewsletterMessages(accessToken: string, senderQuery: string): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({ q: `${senderQuery} newer_than:3d`, maxResults: '10' })
  const response = await fetch(`${GMAIL_API_BASE}/messages?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    throw new Error(`Gmail newsletter list failed: ${response.status} ${await response.text()}`)
  }
  const data = (await response.json()) as { messages?: { id: string }[] }
  return data.messages ?? []
}

/** Messages matching a Gmail search, newest first, read or not; the caller remembers which it has handled. */
export async function listMessagesForSearch(accessToken: string, query: string, maxResults = 10): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({ q: query, maxResults: String(maxResults) })
  const response = await fetch(`${GMAIL_API_BASE}/messages?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    throw new Error(`Gmail message list failed: ${response.status} ${await response.text()}`)
  }
  const data = (await response.json()) as { messages?: { id: string }[] }
  return data.messages ?? []
}

interface GmailPart {
  mimeType?: string
  body?: { data?: string }
  parts?: GmailPart[]
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8')
}

function findHtmlPart(part: GmailPart | undefined): string | null {
  if (!part) return null
  if (part.mimeType === 'text/html' && part.body?.data) {
    return decodeBase64Url(part.body.data)
  }
  if (part.parts) {
    for (const child of part.parts) {
      const found = findHtmlPart(child)
      if (found) return found
    }
  }
  return null
}

export async function getMessageHtml(accessToken: string, id: string): Promise<string | null> {
  const response = await fetch(`${GMAIL_API_BASE}/messages/${id}?format=full`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) {
    throw new Error(`Gmail message get failed: ${response.status} ${await response.text()}`)
  }
  const data = (await response.json()) as { payload?: GmailPart }
  return findHtmlPart(data.payload)
}

export async function markMessageRead(accessToken: string, id: string): Promise<void> {
  await fetch(`${GMAIL_API_BASE}/messages/${id}/modify`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ removeLabelIds: ['UNREAD'] }),
  })
}

// Google Alerts wrap every real destination in a redirect link
// (google.com/url?q=<encoded destination>&...) — this unwraps those and
// filters out Google's own housekeeping links (unsubscribe, manage alerts,
// account/policy pages) so only real article URLs come out.
const GOOGLE_HOUSEKEEPING_HOSTS = ['google.com', 'accounts.google.com', 'myaccount.google.com', 'policies.google.com']

export function extractAlertUrls(html: string): string[] {
  const $ = cheerio.load(html)
  const urls = new Set<string>()

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')
    if (!href) return

    try {
      const parsed = new URL(href)
      if (parsed.hostname.endsWith('google.com')) {
        // Google Alerts redirect links use `url=`; plain Google search
        // result redirects use `q=` — support both since Alerts formatting
        // has changed before and either could show up.
        const wrapped = parsed.searchParams.get('url') ?? parsed.searchParams.get('q')
        if (wrapped) {
          const wrappedUrl = new URL(wrapped)
          if (!GOOGLE_HOUSEKEEPING_HOSTS.some((h) => wrappedUrl.hostname.endsWith(h))) {
            urls.add(wrappedUrl.toString())
          }
        }
        return
      }
      if (!GOOGLE_HOUSEKEEPING_HOSTS.some((h) => parsed.hostname.endsWith(h))) {
        urls.add(parsed.toString())
      }
    } catch {
      // Not a well-formed URL — skip it.
    }
  })

  return Array.from(urls)
}

// ── CRM sweep helpers (Phase 7) ──────────────────────────────────────────────

export interface GmailHeaderMessage {
  id: string
  threadId: string
  internalDate: Date
  from: string | null
  to: string[]
  cc: string[]
  subject: string | null
  snippet: string | null
  /** The RFC 822 Message-ID: the same in every mailbox that holds a copy, and what a reply's In-Reply-To names. */
  rfcMessageId: string | null
}

/**
 * Every address this mailbox sends as, from Gmail's own settings.
 *
 * Authoritative for aliases and needs no upkeep: add a send-as address in
 * Gmail and the next sweep knows it's you. Returns [] rather than failing
 * the sweep if the call is refused.
 */
export async function getSendAsAddresses(accessToken: string): Promise<string[]> {
  const res = await fetchWithRetry(new URL('https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs'), accessToken)
  if (!res.ok) return []
  const data = (await res.json()) as { sendAs?: { sendAsEmail?: string }[] }
  return (data.sendAs ?? []).map((s) => s.sendAsEmail ?? '').filter(Boolean)
}

/**
 * Excluded from every CRM query.
 *
 * Drafts were not, and a draft with a recipient looks exactly like a sent
 * message to the sweep — an empty autosaved compose to a contact was logged
 * as an email to them, doubling their touch count and marking them as
 * owing a reply to something never sent.
 */
const NOT_MAIL = '-in:spam -in:trash -in:drafts'

/** Message ids in a rolling window, newest first. */
export async function listMessagesSince(
  accessToken: string,
  since: Date,
  max = 400
): Promise<string[]> {
  return listMessagesByQuery(accessToken, `after:${Math.floor(since.getTime() / 1000)} ${NOT_MAIL}`, max)
}

/**
 * Every message exchanged with one address since `since`, for the
 * one-person, on-demand backfill triggered from the "do you have their
 * email?" prompt.
 *
 * `since` used to be absent — a real relationship can be years deep and
 * that was the point of asking. It is now required by every caller and set
 * to the CRM cutoff, for two reasons: a decade of personal mail with
 * someone who later became an advisor is not CRM activity, and fetching it
 * is what made this call time out. Each message costs two further API
 * round trips (headers, then body), so an unbounded history could not
 * finish inside a serverless request — it wrote a partial history and died
 * before recomputing the person's touch fields, leaving a record that had
 * mail logged against it and still read "never contacted".
 */
export async function listMessagesForAddress(
  accessToken: string,
  email: string,
  since: Date,
  max = 250
): Promise<string[]> {
  const after = `after:${Math.floor(since.getTime() / 1000)}`
  return listMessagesByQuery(accessToken, `${addressClause(email)} ${after} ${NOT_MAIL}`, max)
}

/**
 * Any header the address appears in.
 *
 * Was from/to only, which missed every thread where they were copied — a
 * real relationship often runs through an assistant with the person cc'd,
 * and those threads are exactly the ones that show the relationship is real.
 */
function addressClause(email: string): string {
  const a = JSON.stringify(email) // quoted so Gmail treats it as one token, not two search terms
  return `{from:${a} to:${a} cc:${a} bcc:${a}}`
}

/**
 * How much correspondence with an address predates `before`, and when the
 * newest of it was — without fetching it.
 *
 * The CRM deliberately ignores mail before its cutoff, but "no past emails"
 * about someone you corresponded with for four years reads as a bug. This
 * lets the caller say what is actually true: nothing recent, plenty older.
 */
export async function olderCorrespondence(
  accessToken: string,
  email: string,
  before: Date,
): Promise<{ count: number; newestAt: Date | null }> {
  const q = `${addressClause(email)} before:${Math.floor(before.getTime() / 1000)} ${NOT_MAIL}`
  const ids = await listMessagesByQuery(accessToken, q, 100)
  if (ids.length === 0) return { count: 0, newestAt: null }
  const newest = await getMessageHeaders(accessToken, ids[0])
  return { count: ids.length, newestAt: newest?.internalDate ?? null }
}

async function listMessagesByQuery(accessToken: string, q: string, max: number): Promise<string[]> {
  const ids: string[] = []
  let pageToken: string | undefined

  while (ids.length < max) {
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
    url.searchParams.set('q', q)
    url.searchParams.set('maxResults', String(Math.min(100, max - ids.length)))
    if (pageToken) url.searchParams.set('pageToken', pageToken)

    const res = await fetchWithRetry(url, accessToken)
    if (!res.ok) throw new Error(`Gmail list failed: ${res.status}${await googleErrorReason(res)}`)
    const data = (await res.json()) as { messages?: { id: string }[]; nextPageToken?: string }
    for (const m of data.messages ?? []) ids.push(m.id)
    if (!data.nextPageToken) break
    pageToken = data.nextPageToken
  }
  return ids
}

/**
 * Headers and Gmail's own snippet for one message.
 *
 * Requests format=metadata with an explicit header allow-list, so the message
 * BODY is never fetched — the snippet Gmail returns alongside metadata is the
 * only content that crosses the wire, and it is the ~200 characters the CRM
 * stores. Asking for `full` and then discarding the body would put whole
 * message bodies in memory and in transit for no benefit.
 */
/**
 * A thousands-of-messages backfill runs long enough to hit real transient
 * 429/5xx responses from Gmail — a single failed fetch silently vanishing an
 * otherwise-real message from the sweep (confirmed: refetching one by hand
 * afterward succeeded on the first try). Retries those with backoff; a 4xx
 * that isn't a rate limit (404, permission) means the message itself is
 * gone or unreachable, so that still fails fast with no retry.
 */
export class GmailFetchError extends Error {
  constructor(public status: number, public messageId: string) {
    super(`Gmail fetch failed (${status}) for message ${messageId}`)
  }
}

/**
 * Gmail says "slow down" with a 403, not only a 429.
 *
 * Its per-user quota errors arrive as 403 with reason rateLimitExceeded or
 * userRateLimitExceeded. This used to retry only 429 and 5xx, so a throttled
 * fetch came straight back as a failure — and every caller treats a failed
 * header fetch as "no such message" and moves on. Under load, real emails
 * were silently dropped from the sync with nothing recorded anywhere.
 */
async function isRateLimited(res: Response): Promise<boolean> {
  if (res.status === 429) return true
  if (res.status !== 403) return false
  const body = await res.clone().text().catch(() => '')
  return /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/i.test(body)
}

/**
 * One pace for every CRM Gmail call in this process.
 *
 * Google allows this app 6,000 quota units per user per minute, and reading a
 * message costs 5 — 1,200 reads a minute, shared with everything else that
 * touches the same mailbox. A sweep of 700-900 messages run flat out spent
 * that in seconds; the retries below then gave up after ~30s, short of the
 * minute the quota needs to refill, and the leftovers were recorded as a
 * failed run. Ten reads a second is half the allowance, and a rate-limit
 * answer pauses every worker rather than just the one that received it.
 */
const MIN_GAP_MS = 100
let nextSlotAt = 0
let pausedUntil = 0

async function takeSlot(): Promise<void> {
  const now = Date.now()
  const at = Math.max(now, nextSlotAt, pausedUntil)
  nextSlotAt = at + MIN_GAP_MS
  if (at > now) await new Promise((r) => setTimeout(r, at - now))
}

async function fetchWithRetry(url: URL, accessToken: string, attempts = 6): Promise<Response> {
  let res: Response | null = null
  for (let i = 0; i < attempts; i++) {
    await takeSlot()
    res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (res.ok) return res
    const limited = await isRateLimited(res)
    const retryable = res.status >= 500 || limited
    if (!retryable) return res
    if (i < attempts - 1) {
      // Honour Retry-After when Gmail sends one; otherwise back off
      // exponentially with jitter. The waits add up to just over a minute,
      // which is how long a spent per-minute quota takes to come back.
      const after = Number(res.headers.get('retry-after'))
      const wait = Math.min(
        Number.isFinite(after) && after > 0 ? after * 1000 : 2000 * 2 ** i + Math.random() * 500,
        30_000,
      )
      if (limited) pausedUntil = Math.max(pausedUntil, Date.now() + wait)
      else await new Promise((r) => setTimeout(r, wait))
    }
  }
  return res!
}

export async function getMessageHeaders(
  accessToken: string,
  id: string
): Promise<GmailHeaderMessage | null> {
  const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`)
  url.searchParams.set('format', 'metadata')
  for (const h of ['From', 'To', 'Cc', 'Subject', 'Date', 'Message-ID']) url.searchParams.append('metadataHeaders', h)

  const res = await fetchWithRetry(url, accessToken)
  // A deleted message is genuinely absent. Anything else is a failure the
  // caller needs to know about rather than read as "nothing here".
  if (res.status === 404) return null
  if (!res.ok) throw new GmailFetchError(res.status, id)
  const data = (await res.json()) as {
    id: string
    threadId: string
    internalDate?: string
    snippet?: string
    payload?: { headers?: { name: string; value: string }[] }
  }

  const header = (name: string) =>
    data.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null
  const split = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])

  return {
    id: data.id,
    threadId: data.threadId,
    internalDate: new Date(Number(data.internalDate ?? Date.now())),
    from: header('From'),
    to: split(header('To')),
    cc: split(header('Cc')),
    subject: header('Subject'),
    snippet: data.snippet ?? null,
    rfcMessageId: header('Message-ID'),
  }
}

// Only ever called for a message already classified as a real CRM contact
// (see sweepGmail) — format=full is a heavier fetch than the metadata call
// every other message gets, so this stays opt-in per message rather than
// the default.
export async function getMessageBody(accessToken: string, id: string, maxChars = 20_000): Promise<string | null> {
  return (await getMessageContent(accessToken, id, maxChars)).body
}

/**
 * The body plus attachment filenames, from the same format=full fetch —
 * filenames come free with it, so knowing a report was attached costs no
 * extra Gmail call.
 */
export async function getMessageContent(
  accessToken: string,
  id: string,
  maxChars = 20_000,
): Promise<{ body: string | null; attachmentNames: string[] }> {
  const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`)
  url.searchParams.set('format', 'full')
  const res = await fetchWithRetry(url, accessToken)
  if (!res.ok) return { body: null, attachmentNames: [] }
  const data = (await res.json()) as GmailFullMessage
  return { body: extractEmailBody(data.payload, maxChars) || null, attachmentNames: getAttachmentFilenames(data.payload) }
}

/** A screenshot from a message, as standard base64 ready for the AI. */
export interface GmailImage { mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; base64: string }

export interface GmailPdf { filename: string; bytes: Uint8Array }

const MAX_PDF_BYTES = 15_000_000

/**
 * The body and the images of one message (attached or pasted-in screenshots), for advice@ and research@.
 * PDFs are read only when asked for (maxPdfs). `failed` is true when Gmail did not return the message at all.
 * Images under minBytes (signature logos, tracking pixels) and over maxBytes are skipped; at most maxImages are read.
 * Needs only gmail.readonly. Never throws for an image: one that cannot be read is left out.
 */
export async function getMessageWithImages(
  accessToken: string,
  id: string,
  opts: { maxChars?: number; maxImages?: number; minBytes?: number; maxBytes?: number; maxPdfs?: number } = {},
): Promise<{ body: string | null; images: GmailImage[]; pdfs: GmailPdf[]; failed: boolean }> {
  const { maxChars = 30_000, maxImages = 4, minBytes = 8_000, maxBytes = 4_500_000, maxPdfs = 0 } = opts
  const url = new URL(`${GMAIL_API_BASE}/messages/${id}`)
  url.searchParams.set('format', 'full')
  const res = await fetchWithRetry(url, accessToken)
  if (!res.ok) return { body: null, images: [], pdfs: [], failed: true }
  const data = (await res.json()) as GmailFullMessage
  const body = extractEmailBody(data.payload, maxChars) || null
  const fetchPart = async (part: { data: string | null; attachmentId: string | null }): Promise<Buffer | null> => {
    let b64url = part.data
    if (!b64url && part.attachmentId) {
      const a = await fetchWithRetry(new URL(`${GMAIL_API_BASE}/messages/${id}/attachments/${part.attachmentId}`), accessToken).catch(() => null)
      if (!a?.ok) return null
      b64url = ((await a.json().catch(() => ({}))) as { data?: string }).data ?? null
    }
    return b64url ? Buffer.from(b64url, 'base64url') : null
  }
  const images: GmailImage[] = []
  for (const part of findImageParts(data.payload)) {
    if (images.length >= maxImages) break
    if (part.size && (part.size < minBytes || part.size > maxBytes)) continue
    const bytes = await fetchPart(part)
    if (!bytes) continue
    if (bytes.length < minBytes || bytes.length > maxBytes) continue
    images.push({ mediaType: part.mimeType as GmailImage['mediaType'], base64: bytes.toString('base64') })
  }
  const pdfs: GmailPdf[] = []
  for (const part of maxPdfs > 0 ? findPdfParts(data.payload).slice(0, maxPdfs) : []) {
    // One that is too large or cannot be fetched still comes back, empty, so the caller can say it was not read.
    const bytes = part.size > MAX_PDF_BYTES ? null : await fetchPart(part)
    pdfs.push({ filename: part.filename, bytes: bytes ?? new Uint8Array() })
  }
  return { body, images, pdfs, failed: false }
}

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf-8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** RFC 2822-escapes a header value that could otherwise break the raw MIME message. */
function encodeHeaderValue(value: string): string {
  return /[^\x20-\x7e]/.test(value) ? `=?UTF-8?B?${Buffer.from(value, 'utf-8').toString('base64')}?=` : value
}

/**
 * Sends an HTML email via the connected Gmail account's own Send As identity
 * — requires the `gmail.send` scope, which existing connections authorized
 * before this feature don't have; sendGmailMessage will 403 for those until
 * reconnected (see the "Send" scope note on the Google connect page).
 */
export async function sendGmailMessage(
  accessToken: string,
  { to, subject, html }: { to: string; subject: string; html: string }
): Promise<{ id: string; threadId: string }> {
  const raw = toBase64Url(
    [
      `To: ${to}`,
      `Subject: ${encodeHeaderValue(subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset="UTF-8"',
      '',
      html,
    ].join('\r\n')
  )

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  })
  if (!res.ok) throw new Error(`Gmail send failed: ${res.status} ${await res.text()}`)
  return res.json()
}

/** The connected mailbox's own address, for deciding direction. */
export async function getProfileEmail(accessToken: string): Promise<string | null> {
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) return null
  const data = (await res.json()) as { emailAddress?: string }
  return data.emailAddress?.toLowerCase() ?? null
}
