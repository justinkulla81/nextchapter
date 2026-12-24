import { describe, expect, it } from 'vitest'
import { findPdfParts } from '@/lib/google/gmail-body'
import { countsForReport, noteBody, noteLink, noteUrl, parsePublished, researchReceiptText, researchTopic, subjectOf } from '@/lib/research-notes/research-text'

const now = new Date('2026-12-24T00:00:00Z')

describe('research@ helpers', () => {
  it('marks for the report only what is academic, current and worthy', () => {
    const good = { sourceKind: 'academic' as const, reportWorthy: true, published: parsePublished('2026-09', now) }
    expect(countsForReport(good, now)).toBe(true)
    expect(countsForReport({ ...good, sourceKind: 'news' }, now)).toBe(false)
    expect(countsForReport({ ...good, reportWorthy: false }, now)).toBe(false)
    expect(countsForReport({ ...good, published: parsePublished('2024-05-01', now) }, now)).toBe(false)
    expect(countsForReport({ ...good, published: null }, now)).toBe(false)
  })

  it('reads only real, past dates', () => {
    expect(parsePublished('2026-11-05', now)?.toISOString().slice(0, 10)).toBe('2026-11-05')
    expect(parsePublished('2026-02-31', now)).toBeNull()
    expect(parsePublished('2027-01', now)).toBeNull()
    expect(parsePublished('last fall', now)).toBeNull()
    expect(parsePublished('', now)).toBeNull()
  })

  it('stores a link so it never collides with news@, and opens the original page', () => {
    const stored = noteUrl('abc', 0, 'https://example.com/paper#s2')
    expect(stored).toBe('https://example.com/paper#nc-research')
    expect(noteLink(stored)).toBe('https://example.com/paper')
    expect(noteLink(noteUrl('abc', 1, null))).toBeNull()
  })

  it('reads the subject back from the topic', () => {
    expect(subjectOf(researchTopic('ai'))).toBe('ai')
    expect(subjectOf('Sent to news@ · positive')).toBeNull()
  })

  it('finds a PDF by type or by file name', () => {
    const parts = findPdfParts({
      mimeType: 'multipart/mixed',
      parts: [
        { mimeType: 'application/pdf', filename: 'a.pdf', body: { attachmentId: '1', size: 5 } },
        { mimeType: 'application/octet-stream', filename: 'B.PDF', body: { attachmentId: '2', size: 5 } },
        { mimeType: 'image/png', filename: 'c.png', body: { attachmentId: '3', size: 5 } },
      ],
    })
    expect(parts.map((p) => p.filename)).toEqual(['a.pdf', 'B.PDF'])
  })

  it('receipt says what was saved, what could not be read, and that nothing goes out', () => {
    const text = researchReceiptText([
      { title: 'AI and entry-level hiring', body: noteBody('A study of payroll records.', ['Hiring fell 13%.']), subject: 'ai', forReport: true, problem: null },
      { title: 'https://example.com/x', body: null, subject: null, forReport: false, problem: 'The page could not be read.' },
    ])
    expect(text).toContain('- Hiring fell 13%.')
    expect(text).toContain('Filed under AI and work. Also marked for the monthly employment report.')
    expect(text).toContain('The page could not be read.')
    expect(text).toContain('Nothing here is published or emailed to anyone.')
    expect(researchReceiptText([])).toContain('nothing was saved')
  })
})
