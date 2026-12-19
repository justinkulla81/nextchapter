import { describe, expect, it } from 'vitest'
import { adviceReceiptText, adviceTopic, isAdviceTopic, sourceFromNote, sourceLabel, tipHasLink, tipUrl } from '@/lib/advice/advice-text'
import { isNegativeTopic } from '@/lib/research/news-inbox-text'

describe('advice@ helpers', () => {
  it('stores tips under their own topic, never one the news tone balance reads as negative', () => {
    expect(adviceTopic('tip')).toBe('Sent to advice@ · tip')
    expect(isAdviceTopic(adviceTopic('trend'))).toBe(true)
    expect(isAdviceTopic('Sent to news@ · positive')).toBe(false)
    expect(isNegativeTopic(adviceTopic('trend'))).toBe(false)
  })

  it('links only to an article, and never collides with the same article sent to news@', () => {
    expect(tipUrl('abc', 0, null)).toBe('advice:abc:0')
    expect(tipUrl('abc', 1, 'https://example.com/story#top')).toBe('https://example.com/story#nc-advice-1')
    expect(tipHasLink('advice:abc:0')).toBe(false)
    expect(tipHasLink('https://example.com/story#nc-advice-1')).toBe(true)
  })

  it('reads the source back from the stored note, defaulting to other', () => {
    expect(sourceFromNote('source: recruiter\nA recruiter on what is in demand.')).toBe('recruiter')
    expect(sourceFromNote('something else')).toBe('other')
    expect(sourceFromNote(null)).toBe('other')
    expect(sourceLabel('job_seeker')).toMatch(/job seeker/)
  })

  it('receipt says what was pulled out and what waits for the owner', () => {
    const text = adviceReceiptText(
      [
        { headline: 'Ask about the top problem', tip: 'In the first call, ask...', source: 'job_seeker', kind: 'tip', queued: true, reason: '' },
        { headline: 'Data roles are hot', tip: 'A recruiter is seeing...', source: 'recruiter', kind: 'trend', queued: false, reason: 'Names a company.' },
      ],
      { images: 1, links: 0, ahead: 2, summary: null },
    )
    expect(text).toContain('Received your email to advice@.')
    expect(text).toContain('1 screenshot')
    expect(text).toContain('Queued for the Tuesday candidate email.')
    expect(text).toContain('Waiting for your OK before it goes to candidates: Names a company.')
    expect(text).toContain('2 tips are ahead of these.')
    expect(text).toContain('https://launchyournextchapter.com/support/admin/digest#advice-tips')
  })

  it('receipt for an email with no tip says so', () => {
    const text = adviceReceiptText([], { images: 0, links: 1, ahead: 0, summary: 'It was a product announcement.' })
    expect(text).toContain('found no job-search tip')
    expect(text).toContain('It was a product announcement.')
  })
})
