import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Paths that create a CrmPerson when no one owns the address. An exact `email` match misses an address stored with capitals
// (SNavarro@ vs snavarro@), which made 16 duplicate people between Nov 1 and Dec 20, 2026. They must ask findEmailOwner,
// which ignores case and Gmail dots and looks at every address a person holds.
const CREATORS = [
  'src/lib/crm/rfp-contacts.ts',
  'src/lib/crm/p0-leads.ts',
  'src/lib/crm/candidate-sync.ts',
  'src/lib/contact/process-submission.ts',
  'src/lib/leads/lifecycle/file-lead.ts',
]

describe('people are found by address regardless of case', () => {
  for (const file of CREATORS) {
    it(file, () => {
      const src = readFileSync(file, 'utf8')
      expect(src).toContain('findEmailOwner(')
      expect(src).not.toMatch(/OR: \[\{ email \}, \{ emails: \{ has: email \} \}\]/)
      expect(src).not.toMatch(/findFirst\(\{ where: \{ email, deletedAt: null \} \}\)/)
    })
  }
})

// The database refuses a second live person with the same address (CrmPerson_email_lower_live_key). Web sign-ups can race
// (two calls for one sign-up in the same millisecond made 5 duplicate pairs in Nov-Dec 2026), so each web path that creates a
// person catches that refusal and reuses the person the other call made.
describe('a sign-up that loses the race reuses the person', () => {
  it('the unique index is kept in prisma/manual', () => {
    const sql = readFileSync('prisma/manual/2026-12-20-crm-person-unique-email.sql', 'utf8')
    expect(sql).toMatch(/CREATE UNIQUE INDEX[^;]+"CrmPerson_email_lower_live_key"[^;]+lower\(email\)[^;]+"deletedAt" IS NULL/)
  })
  for (const file of ['src/lib/leads/lifecycle/file-lead.ts', 'src/lib/crm/b2b-signup-lead.ts', 'src/lib/contact/process-submission.ts']) {
    it(file, () => expect(readFileSync(file, 'utf8')).toContain('isEmailTaken(error)'))
  }
})

describe('isEmailTaken', async () => {
  const { isEmailTaken } = await import('@/lib/crm/email-owner')
  it('is the unique-address refusal', () => {
    expect(isEmailTaken({ code: 'P2002', meta: { target: 'CrmPerson_email_lower_live_key' } })).toBe(true)
    expect(isEmailTaken({ code: 'P2002', meta: { target: ['email'] } })).toBe(true)
    expect(isEmailTaken({ code: 'P2002' })).toBe(true)
  })
  it('is not another failure', () => {
    expect(isEmailTaken({ code: 'P2002', meta: { target: ['linkedinSlug'] } })).toBe(false)
    expect(isEmailTaken({ code: 'P2025' })).toBe(false)
    expect(isEmailTaken(new Error('timeout'))).toBe(false)
    expect(isEmailTaken(null)).toBe(false)
  })
})
