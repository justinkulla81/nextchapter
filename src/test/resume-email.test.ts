import { describe, expect, it } from 'vitest'
import { emailInResume } from '@/lib/leads/resume-email'

describe('emailInResume', () => {
  it('finds the contact address at the top of a résumé', () => {
    expect(emailInResume('Dana Fields  Seattle, WA  Dana.Fields@Gmail.com  (206) 555-0100  Experience ...')).toBe('dana.fields@gmail.com')
  })
  it('skips placeholders and company mailboxes', () => {
    expect(emailInResume('send to careers@acme.com or you@example.com; me: dana@fields.io.')).toBe('dana@fields.io')
  })
  it('returns null when there is none', () => {
    expect(emailInResume('No address here')).toBeNull()
  })
})
