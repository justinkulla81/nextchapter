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
