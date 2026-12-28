/**
 * The leader and website a chamber names on its latest e-filed Form 990 or 990-EZ. Pure: contacts.ts fetches the XML (the IRS
 * e-file index gives the filing's object id; the GivingTuesday 990 data lake, a public AWS open-data bucket, serves the file).
 */

export interface Leader { name: string; title: string | null; firstLast: boolean }

const EXEC = /\b(president|ceo|chief executive|executive director|exec(utive)? dir)/i
const NOT_EXEC = /\b(board|chair|vice|vp|past|elect|treasurer|secretary)\b/i

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
const tag = (xml: string, name: string): string | null => {
  const m = xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))
  return m ? decode(m[1]) : null
}
const tokens = (s: string) => new Set(s.toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter((t) => t.length > 1))

/** "JANE Q DOE" → "Jane Q Doe". */
export function personName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => w.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('-'))
    .join(' ')
}

/** A title in title case with its acronyms kept: "PRESIDENT & CEO" → "President & CEO". */
const titleText = (s: string) => personName(s).replace(/\b(Ceo|Cfo|Coo|Cmo|Vp|Svp|Evp|Cce|Iom|Ccim)\b/g, (m) => m.toUpperCase())

/** People listed with a title and pay, from Part VII (990) or the officer list (990-EZ). */
function officers(xml: string): { name: string; title: string; pay: number }[] {
  const out: { name: string; title: string; pay: number }[] = []
  for (const grp of ['Form990PartVIISectionAGrp', 'OfficerDirectorTrusteeEmplGrp']) {
    for (const m of xml.matchAll(new RegExp(`<${grp}>([\\s\\S]*?)</${grp}>`, 'g'))) {
      const b = m[1]
      const name = tag(b, 'PersonNm')
      const title = tag(b, 'TitleTxt')
      const pay = Number(tag(b, 'ReportableCompFromOrgAmt') ?? tag(b, 'CompensationAmt') ?? 0) || 0
      if (name && title) out.push({ name, title, pay })
    }
  }
  return out
}

export function parse990(xml: string): { leader: Leader | null; website: string | null; dba: string | null } {
  const dbaBlock = xml.match(/<DoingBusinessAsName>([\s\S]*?)<\/DoingBusinessAsName>/)?.[1]
  const dba = dbaBlock ? [tag(dbaBlock, 'BusinessNameLine1Txt'), tag(dbaBlock, 'BusinessNameLine2Txt')].filter(Boolean).join(' ').trim() || null : null
  const site = tag(xml, 'WebsiteAddressTxt')
  const website = site && /\./.test(site) && !/^(n\/?a|none)$/i.test(site) ? site.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : null
  const list = officers(xml)
  const execs = list.filter((o) => EXEC.test(o.title) && !NOT_EXEC.test(o.title)).sort((a, b) => b.pay - a.pay)
  // The principal officer is written first name first; Part VII names are not (often "DOE JANE").
  const principal = tag(xml, 'PrincipalOfficerNm')
  if (principal && !/^(same|see|n\/?a)/i.test(principal)) {
    const t = tokens(principal)
    const match = list.find((o) => [...tokens(o.name)].filter((x) => t.has(x)).length >= Math.min(2, t.size))
    return { leader: { name: personName(principal), title: match?.title ? titleText(match.title) : null, firstLast: true }, website, dba }
  }
  // The person who signed the return, when they are the chief executive (written first name first too).
  const signer = xml.match(/<BusinessOfficerGrp>([\s\S]*?)<\/BusinessOfficerGrp>/)?.[1]
  const signerName = signer ? tag(signer, 'PersonNm') : null
  const signerTitle = signer ? tag(signer, 'PersonTitleTxt') : null
  if (signerName && signerTitle && EXEC.test(signerTitle) && !NOT_EXEC.test(signerTitle)) {
    return { leader: { name: personName(signerName), title: titleText(signerTitle), firstLast: true }, website, dba }
  }
  if (execs[0]) return { leader: { name: personName(execs[0].name), title: titleText(execs[0].title), firstLast: false }, website, dba }
  return { leader: null, website, dba }
}

/** First and last name for the email finder: middle initials and suffixes dropped. */
export function splitName(full: string): { first: string; last: string } | null {
  const parts = full.replace(/[.,]/g, ' ').split(/\s+/).filter((p) => p && !/^(jr|sr|ii|iii|iv|phd|md|cce|iom|ccim|cae|mba|esq)$/i.test(p))
  if (parts.length < 2) return null
  const first = parts[0]
  const last = parts[parts.length - 1]
  return first.length > 1 && last.length > 1 ? { first, last } : null
}
