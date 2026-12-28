// A member company's public profile (MemberCompanyProfile): the pure parts. What a form sends is checked and tidied here; the
// reads and writes are in ./member-profile.ts.

export const ABOUT_MAX = 400
export const WHY_MAX = 600
export const BENEFITS_MAX = 12
export const BENEFIT_MAX = 80

export interface MemberProfile {
  memberCompanyId: string
  institutionId: string
  companyId: string | null
  logoUrl: string | null
  about: string | null
  whyWorkHere: string | null
  benefits: string[]
  considersRelocation: boolean
  published: boolean
  updatedAt: Date | null
}

export interface ProfileInput {
  logoUrl: string | null
  about: string | null
  whyWorkHere: string | null
  benefits: string[]
  considersRelocation: boolean
  published: boolean
}

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** One benefit per line (or comma-separated on one line), tidied, duplicates dropped, at most twelve. */
export function parseBenefits(raw: unknown): string[] {
  const text = typeof raw === 'string' ? raw : ''
  const parts = text.includes('\n') ? text.split('\n') : text.split(',')
  const seen = new Set<string>()
  const out: string[] = []
  for (const p of parts) {
    const b = clean(p).replace(/^[-*•]\s*/, '')
    if (!b || seen.has(b.toLowerCase())) continue
    seen.add(b.toLowerCase())
    out.push(b)
  }
  return out
}

/** Checks a profile form. An error says what to fix; the values come back either way so the form keeps what was typed. */
export function readProfileInput(f: { get(name: string): unknown }): { ok: true; value: ProfileInput } | { ok: false; error: string } {
  const about = clean(f.get('about'))
  const why = clean(f.get('whyWorkHere'))
  const logo = clean(f.get('logoUrl'))
  const benefits = parseBenefits(f.get('benefits'))
  if (about.length > ABOUT_MAX) return { ok: false, error: `"What you do" is ${about.length} characters. Keep it to ${ABOUT_MAX}.` }
  if (why.length > WHY_MAX) return { ok: false, error: `"Why work here" is ${why.length} characters. Keep it to ${WHY_MAX}.` }
  if (benefits.length > BENEFITS_MAX) return { ok: false, error: `List up to ${BENEFITS_MAX} benefits; you have ${benefits.length}.` }
  const long = benefits.find((b) => b.length > BENEFIT_MAX)
  if (long) return { ok: false, error: `Shorten "${long.slice(0, 30)}…" to ${BENEFIT_MAX} characters.` }
  if (logo && !/^https:\/\/[^\s]+\.[^\s]+$/i.test(logo)) return { ok: false, error: 'The logo must be a web address starting with https://.' }
  const published = f.get('published') === 'on' || f.get('published') === 'true'
  if (published && !about && !why) return { ok: false, error: 'Add "What you do" or "Why work here" before you publish the profile.' }
  return {
    ok: true,
    value: {
      logoUrl: logo || null,
      about: about || null,
      whyWorkHere: why || null,
      benefits,
      considersRelocation: f.get('considersRelocation') === 'on' || f.get('considersRelocation') === 'true',
      published,
    },
  }
}

/** What a published profile shows: nothing when it is not published or says nothing. */
export function shownProfile(p: MemberProfile | null): MemberProfile | null {
  if (!p || !p.published) return null
  if (!p.about && !p.whyWorkHere && !p.benefits.length && !p.considersRelocation) return null
  return p
}
