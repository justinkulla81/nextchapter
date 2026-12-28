import { describe, expect, it } from 'vitest'
import { nextToHandle, ownerMailQuery } from '@/lib/inbox/address-query'
import { monthlyResearchEmail, previousMonth, type MonthlyNote } from '@/lib/research-notes/monthly-text'

const note = (over: Partial<MonthlyNote> = {}): MonthlyNote => ({
  id: 'a', title: 'AI & hiring', summary: 's', url: 'https://example.com/p#nc-research', discoveryTopic: 'Sent to research@ · ai',
  newsSource: 'NBER', newsArticleDate: new Date('2026-11-01T00:00:00Z'), forReport: true, ...over,
})

describe('owner inbox search', () => {
  it('finds mail however it was addressed', () => {
    expect(ownerMailQuery('research@x.com', ['a@x.com', 'b@x.com'], '3d')).toBe('{to:research@x.com cc:research@x.com bcc:research@x.com} from:(a@x.com OR b@x.com) newer_than:3d')
  })
  it('works through a burst larger than one run, oldest first, losing none', () => {
    const newestFirst = Array.from({ length: 25 }, (_, i) => 25 - i)
    const handled = new Set<number>()
    const runs: number[][] = []
    for (let i = 0; i < 4; i++) {
      const batch = nextToHandle(newestFirst, (m) => handled.has(m), 10)
      batch.forEach((m) => handled.add(m))
      runs.push(batch)
    }
    expect(runs.map((r) => r.length)).toEqual([10, 10, 5, 0])
    expect(runs[0][0]).toBe(1)
    expect(handled.size).toBe(25)
  })
})

describe('monthly research email', () => {
  it('covers the calendar month before, across a year end', () => {
    expect(previousMonth(new Date('2027-01-01T12:00:00Z'))).toMatchObject({ key: '2026-12', label: 'December 2026', start: new Date('2026-12-01T00:00:00Z'), end: new Date('2027-01-01T00:00:00Z') })
  })
  it('links claims to the original source and ignores a note number that does not exist', () => {
    const { subject, html } = monthlyResearchEmail('December 2026', [note()], 1, {
      overview: 'Overview <b>', themes: [{ heading: 'Hiring slowed', takeaway: 'It fell.', notes: [0, 9] }], uses: [{ action: 'Add a slide.', why: 'It fits.', notes: [0] }],
    })
    expect(subject).toBe('Your research for December 2026: 1 item')
    expect(html).toContain('href="https://example.com/p"')
    expect(html).toContain('Overview &lt;b&gt;')
    expect(html).toContain('AI &amp; hiring')
    expect(html).toContain('on the employment report list')
    expect(html).toContain('Ways to use it')
  })
  it('sends the list alone when there is no written summary, unread items included', () => {
    const { html } = monthlyResearchEmail('December 2026', [note({ discoveryTopic: 'Sent to research@', url: 'research:m:0', title: 'Scan.pdf', newsSource: null })], 1, null)
    expect(html).toContain('could not be produced')
    expect(html).toContain('Saved but not summarized')
    expect(html).toContain('Scan.pdf')
  })
})
