import { describe, it, expect } from 'vitest'
import { isRealOrgName } from '@/lib/crm/normalize'
import { parseCsv, toRows, linkedinSlug, cleanPersonName, parseCheckSize, parseDateish } from '../../scripts/crm/parse'
import { repairAmounts } from '../../scripts/crm/amount-repair'

describe('parseCsv', () => {
  it('keeps a quoted newline inside one field', () => {
    // The real failure this guards against: the exported Networking CRM has
    // newlines inside quoted note fields, so a line-based parser merges two
    // contacts into one corrupted row (3,552 physical lines, 3,551 records).
    const csv = 'Name,Notes\nAda,"line one\nline two"\nGrace,fine'
    const rows = parseCsv(csv)
    expect(rows).toHaveLength(3)
    expect(rows[1]).toEqual(['Ada', 'line one\nline two'])
    expect(rows[2]).toEqual(['Grace', 'fine'])
  })

  it('handles quoted commas and escaped quotes', () => {
    const rows = parseCsv('A,B\n"x, y","he said ""hi"""')
    expect(rows[1]).toEqual(['x, y', 'he said "hi"'])
  })

  it('drops blank lines, which is why header offsets must be found not assumed', () => {
    const rows = parseCsv('Notes:\n\nFirst Name,Last Name\nAda,Lovelace')
    expect(rows.map((r) => r[0])).toEqual(['Notes:', 'First Name', 'Ada'])
  })
})

describe('toRows', () => {
  it('treats placeholder dashes as empty', () => {
    const rows = toRows('Name,Org\nAda,—')
    expect(rows[0].get('Name')).toBe('Ada')
    expect(rows[0].get('Org')).toBeNull()
  })

  it('reports the spreadsheet row number for provenance', () => {
    const rows = toRows('Name\nAda\nGrace')
    expect(rows[0].rowNumber).toBe(2)
    expect(rows[1].rowNumber).toBe(3)
  })
})

describe('linkedinSlug', () => {
  it.each([
    ['https://www.linkedin.com/in/caribou', 'caribou'],
    ['https://linkedin.com/in/Caribou/', 'caribou'],
    ['http://www.linkedin.com/in/jane-doe-123?trk=x', 'jane-doe-123'],
    ['https://example.com/in/nope', null],
    [null, null],
  ])('%s -> %s', (input, expected) => {
    expect(linkedinSlug(input)).toBe(expected)
  })
})

describe('cleanPersonName', () => {
  it('strips credential suffixes and parentheticals', () => {
    expect(cleanPersonName('Juan Zavala, CFA, CAIA')).toBe('Juan Zavala')
    expect(cleanPersonName('Vinit Nijhawan (he/him)')).toBe('Vinit Nijhawan')
    expect(cleanPersonName('🌀Mike Taylor')).toBe('Mike Taylor')
  })
})

describe('parseCheckSize', () => {
  it('reads a range', () => {
    expect(parseCheckSize('$250K–$1M')).toEqual({ min: 250_000, max: 1_000_000 })
  })
  it('treats "up to" as a ceiling, not a floor', () => {
    expect(parseCheckSize('Up to ~$1M')).toEqual({ min: null, max: 1_000_000 })
  })
  it('returns nulls for prose', () => {
    expect(parseCheckSize('Program-dependent')).toEqual({ min: null, max: null })
  })
  it('reads commas and words, not just the digits before the comma', () => {
    // The old pattern stopped at the comma: "$25,000" was stored as 25 on 404 grant rows.
    expect(parseCheckSize('Up to $330,000 per grantee')).toEqual({ min: null, max: 330_000 })
    expect(parseCheckSize('$17,000,000 total; 8-32 awards')).toEqual({ min: 17_000_000, max: 17_000_000 })
    expect(parseCheckSize('$1.5 million')).toEqual({ min: 1_500_000, max: 1_500_000 })
    expect(parseCheckSize('$250,000 catalytic; prior scale grants $500K–$1.5M/year')).toEqual({ min: 250_000, max: 1_500_000 })
    expect(parseCheckSize('$2 billion program')).toEqual({ min: 2_000_000_000, max: 2_000_000_000 })
  })
})

describe('parseDateish', () => {
  it('finds an ISO date inside prose', () => {
    expect(parseDateish('Applications 2026-08-08 to 2026-09-22')?.toISOString().slice(0, 10)).toBe('2026-08-08')
  })
  it('returns null for "Rolling" rather than inventing a date', () => {
    // 241 of 252 deadline cells in the funding sheet are prose like this.
    // A fake date here would poison the urgency term in the priority score.
    expect(parseDateish('Rolling')).toBeNull()
    expect(parseDateish('Rolling (via partner)')).toBeNull()
  })
})

describe('isRealOrgName', () => {
  it('rejects placeholders that arrive where a company should be', () => {
    for (const junk of ['Self-employed', 'self employed', 'Independent', 'Confidential', 'N/A', '—', '']) {
      expect(isRealOrgName(junk)).toBe(false)
    }
  })
  it('accepts real organizations', () => {
    for (const real of ['Owl Ventures', 'SemperVirens VC', 'AARP']) {
      expect(isRealOrgName(real)).toBe(true)
    }
  })
})

describe('repairAmounts', () => {
  it('re-reads a value only from the text that produced it', () => {
    expect(repairAmounts({ min: null, max: 330 }, ['Up to $330,000 per grantee/consortium'])).toEqual({ min: null, max: 330_000, how: 'REPARSED' })
    expect(repairAmounts({ min: 250, max: 1_500_000 }, ['$250,000 catalytic; prior scale grants $500K–$1.5M/year'])).toEqual({ min: 250_000, max: 1_500_000, how: 'REPARSED' })
  })
  it('skips a text that does not reproduce the stored value, and clears only the broken side', () => {
    // The funder note belongs to a different program of the same funder.
    expect(repairAmounts({ min: 1, max: 1 }, ['About $290,000,000 per year'])).toEqual({ min: null, max: null, how: 'CLEARED' })
    expect(repairAmounts({ min: 1, max: 500_000_000 }, [null])).toEqual({ min: null, max: 500_000_000, how: 'CLEARED' })
  })
  it('treats a total too large for the column as unknown', () => {
    expect(repairAmounts({ min: 4, max: 4 }, ['$4B over five years'])).toEqual({ min: null, max: null, how: 'REPARSED' })
  })
  it('never keeps a value under $1,000 after re-reading', () => {
    expect(repairAmounts({ min: 1, max: 10_000_000 }, ['$1–$10M'])).toEqual({ min: null, max: 10_000_000, how: 'REPARSED' })
  })
})
