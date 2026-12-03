import { isRoleAddress, localPart } from '@/lib/email/generic-address'
import { isAutomatedAddress } from '@/lib/crm/sync-matching'
import { looksLikeOrgOrSpamName } from '@/lib/crm/person-plausibility'

/**
 * The named person an RFP, grant or bid publishes as its contact, made fit for the CRM. Pure, so every source (Grants.gov,
 * SAM.gov, workforce-board bid documents, the AI-read board RFPs, the bid evaluator) and the backfill share one rule:
 *
 *  - a person, not a team or a mailbox: "Challenge Team", "U.S. National Science Foundation", "Grants Management Office" are dropped;
 *  - their own address only: an email is kept when its mailbox carries the person's name (jan.whiting@, mrye@, vjbrown@).
 *    A shared mailbox (grantapplicationquestions@, esdgpbids@, bids@, info@) is never stored on the person (owner, 2026-11-24);
 *    the person is still filed, with their phone, because the name and the RFP are what make them worth having.
 */

export interface RfpContact { fullName: string; title: string | null; email: string | null; phone: string | null }
export interface RawContact { name?: string | null; title?: string | null; email?: string | null; phone?: string | null }

/** Words that make a "name" a team, an office or an organization rather than a person. */
const NOT_A_PERSON = /\b(team|office|staff|desk|department|dept|unit|division|bureau|agency|program|programs|procurement|purchasing|grants|support|help|helpdesk|services?|management|administration|administrator|contracting|contracts|officer|specialist|coordinator|director|manager|analyst|u\.?s\.?|national|state|county|city|federal|foundation|commission|authority|none|n\/a|unknown|tbd|see|contact|questions?|email|mail|phone|website|portal|proposals?|request|requests|registration|form|forms|security|privacy|purchase|oig|labor|rfp|rfq|bid|bids|submission|submissions|attn)\b/i
const HONORIFIC = /^(attention|attn|mr|mrs|ms|miss|dr|prof|hon)[.:]?\s+/i
const SUFFIX = /,?\s+(ph\.?d|ed\.?d|j\.?d|m\.?b\.?a|m\.?p\.?a|m\.?s\.?w|cpa|esq|jr|sr|ii|iii|iv)\.?$/i

export function cleanName(raw: string): string | null {
  let n = raw.replace(/\[email[^\]]*\]/gi, ' ').replace(/\s+/g, ' ').trim()
  n = n.replace(HONORIFIC, '')
  for (let i = 0; i < 3; i++) n = n.replace(SUFFIX, '').trim()
  n = n.replace(/^[^A-Za-z]+|[^A-Za-z.]+$/g, '')
  if (!n || /\d|@|\//.test(n)) return null
  n = n.split(' ').map((w) => w.replace(/['’]+$/, '')).join(' ')
  const words = n.split(' ')
  if (words.length < 2 || words.length > 4) return null
  // Every word capitalized (a particle like "de" or "van" aside): "Not specified in document" is not a name.
  if (!words.every((w) => /^[A-Z][A-Za-z'’.-]*$/.test(w) || /^(de|del|der|van|von|la|le|da|di|du|st\.?)$/i.test(w))) return null
  if (!/^[A-Z]/.test(words[0]) || !/^[A-Z]/.test(words[words.length - 1])) return null
  if (NOT_A_PERSON.test(n) || looksLikeOrgOrSpamName(n)) return null
  // ALL CAPS names come from forms; keep them readable.
  return n === n.toUpperCase() ? words.map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ') : n
}

/** The person's own mailbox: not a role or system address, and its local part carries their first or last name or initials. */
export function isPersonalEmailFor(email: string, fullName: string): boolean {
  const e = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) || isRoleAddress(e) || isAutomatedAddress(e)) return false
  const local = localPart(e).replace(/[^a-z]/g, '')
  const words = fullName.toLowerCase().replace(/[^a-z\s-]/g, '').split(/[\s-]+/).filter(Boolean)
  if (words.length < 2) return false
  const first = words[0]
  const last = words[words.length - 1]
  if (last.length >= 3 && local.includes(last)) return true
  if (first.length >= 3 && local.startsWith(first)) return true
  // vjbrown@ for "VJ Brown", mrye@ for "Marla Rye": initials then the last name, or a short last name.
  return local.startsWith(first.charAt(0)) && last.length >= 2 && local.endsWith(last)
}

export function cleanPhone(raw: string | null | undefined): string | null {
  const p = (raw ?? '').replace(/\([^)]*[a-z][^)]*\)/gi, ' ').replace(/\s+/g, ' ').trim()
  const digits = p.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 15) return null
  return p.slice(0, 40)
}

/** One raw contact, made fit for the CRM, or null when it is not a named person. */
export function cleanContact(raw: RawContact): RfpContact | null {
  const fullName = cleanName(raw.name ?? '')
  if (!fullName) return null
  const email = raw.email && isPersonalEmailFor(raw.email, fullName) ? raw.email.trim().toLowerCase() : null
  const title = (raw.title ?? '').replace(/\s+/g, ' ').replace(/\(title not shown\)/i, '').trim()
  // "Program contact", "Grant contacts", "Per page", "Contact for application inquiries" say nothing about the person's job.
  const t = title.replace(/^(ph\.?\s?d|ed\.?\s?d|j\.?\s?d|m\.?b\.?a)\.?,?\s*/i, '').replace(/^[\s,;:–—-]+/, '').trim()
  const noTitle = !t || /\bcontacts?\b|titles? not|^per page|^author/i.test(t)
  const cased = t === t.toUpperCase() ? t.toLowerCase().replace(/\b[a-z]/g, (ch) => ch.toUpperCase()) : t
  return { fullName, title: noTitle ? null : cased.slice(0, 120), email, phone: cleanPhone(raw.phone) }
}

/**
 * The "Contact: ..." line our RFP readers write into a lead's next step:
 *   "Contact: Marla Rye, Executive Director · mrye@workforceessentials.com · (931) 905-3504 · https://..."
 *   "Contact: Leslie J. Williams or Debra Vaughn · ccwib@ccwib.com"
 * Several names joined by "or"/"and" are each a contact; the title goes with the first.
 */
export function parseContactLine(line: string): RfpContact[] {
  const m = /Contact:\s*(.+)/i.exec(line)
  if (!m) return []
  const parts = m[1].replace(/\((read by|not verified|checked)[^)]*\)/gi, '').split(/\s+·\s+/).map((s) => s.trim()).filter(Boolean)
  if (!parts.length) return []
  // Every address on the line; each name takes the one that carries its name (several names come with "a; b" or "a / b").
  const emails = [...m[1].matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((e) => e[0])
  const phone = parts.find((p) => !p.includes('@') && !/^https?:/i.test(p) && /\d{3}.*\d{4}/.test(p) && cleanPhone(p)) ?? null
  // "Campus contacts: A (x); B (y), Title" and "Joe Z (STEM, Fintech) / Gemini C (...)": drop the label and the asides first.
  const head = parts[0].replace(/^[^:]{0,40}:\s*/, '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  // A second, different contact written after a ";" with its own address ("...; press contact Patrice Gist, p@x.gov") is cut off.
  const headOnly = head.includes('@') ? head.split(';')[0] : head
  if (headOnly.includes('@')) return []
  const comma = headOnly.indexOf(',')
  const namePart = comma >= 0 ? headOnly.slice(0, comma) : headOnly
  const title = comma >= 0 ? headOnly.slice(comma + 1).trim() : null
  const names = namePart.split(/\s+(?:or|and|&)\s+|\s*[/;]\s*/i)
  const out: RfpContact[] = []
  names.forEach((n, i) => {
    const name = cleanName(n)
    const email = (name && emails.find((e) => isPersonalEmailFor(e, name))) ?? (emails.length === 1 ? emails[0] : null)
    const c = cleanContact({ name: n, title: i === 0 ? title : null, email, phone })
    if (c && !out.some((o) => o.fullName.toLowerCase() === c.fullName.toLowerCase())) out.push(c)
  })
  return out
}

/** Grants.gov synopsis: agencyContactName holds "Name\nTitle"; the email and phone are separate fields. */
export function grantsGovContact(syn: { agencyContactName?: string | null; agencyContactEmail?: string | null; agencyContactPhone?: string | null } | null | undefined): RfpContact | null {
  if (!syn?.agencyContactName) return null
  const lines = syn.agencyContactName.split(/\r?\n/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return cleanContact({ name: lines[0], title: lines[1] ?? null, email: syn.agencyContactEmail, phone: syn.agencyContactPhone })
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?:\s*(?:x|ext\.?)\s*\d{1,5})?/i
const NAME_RE = /\b((?:[A-Z][a-zA-Z'’-]+|[A-Z]\.)(?:\s+(?:[A-Z][a-zA-Z'’-]+|[A-Z]\.)){1,3})\b/g

/**
 * Named contacts in a bid document's text, with no model: each personal-looking email, and the name near it (within ~250
 * characters) whose words match the mailbox. A name that does not match its mailbox is not guessed at. Up to `max`.
 */
export function contactsFromText(text: string, max = 3): RfpContact[] {
  const out: RfpContact[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(EMAIL_RE)) {
    const email = m[0].replace(/\.$/, '').toLowerCase()
    if (seen.has(email) || isRoleAddress(email) || isAutomatedAddress(email)) continue
    seen.add(email)
    const at = m.index ?? 0
    const before = text.slice(Math.max(0, at - 250), at)
    const after = text.slice(at + m[0].length, at + m[0].length + 120)
    let best: string | null = null
    for (const nm of `${before}\n${after}`.matchAll(NAME_RE)) {
      const name = cleanName(nm[1])
      if (name && isPersonalEmailFor(email, name)) best = name // the nearest match before the address wins (last one seen)
      if (best && nm.index !== undefined && nm.index > before.length) break
    }
    if (!best) continue
    // Title: the text right after the name on its line, when it reads like one ("Procurement Officer").
    const ctx = `${before}${m[0]}${after}`
    const lineAfterName = new RegExp(`${best.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[,–—-]?\\s*([A-Z][A-Za-z &/,-]{3,60})`).exec(ctx)
    const title = lineAfterName && /officer|director|manager|coordinator|specialist|administrator|analyst|executive|president|chief|purchasing|procurement|contract|program|grants?/i.test(lineAfterName[1])
      ? lineAfterName[1].split(/\s{2,}|\n/)[0].replace(/[,\s]+$/, '') : null
    const phone = PHONE_RE.exec(after)?.[0] ?? PHONE_RE.exec(before.slice(-120))?.[0] ?? null
    const c = cleanContact({ name: best, title, email, phone })
    if (c && !out.some((o) => o.fullName === c.fullName)) out.push(c)
    if (out.length >= max) break
  }
  return out
}

export interface RfpRef { title: string; url: string; deadline?: Date | null; source: string }

/** The line on the person's notes that says which RFP they are the contact for. Notes, not an activity: an activity is a touch. */
export function rfpRefLine(r: RfpRef): string {
  const due = r.deadline ? ` (due ${r.deadline.toISOString().slice(0, 10)})` : ''
  return `RFP contact (${r.source}): ${r.title.replace(/\s+/g, ' ').trim().slice(0, 200)}${due} — ${r.url}`
}

/** Notes with the RFP line added once (keyed on the URL). Null when it is already there. */
export function notesWithRef(notes: string | null, r: RfpRef): string | null {
  if (notes?.includes(r.url)) return null
  return [notes?.trim() || null, rfpRefLine(r)].filter(Boolean).join('\n')
}
