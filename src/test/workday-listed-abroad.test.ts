import { describe, expect, it } from 'vitest'
import { classifyLocation } from '@/lib/jobs/us-location'

// The Workday feeds skip a new job before fetching it when its listing's place is abroad (2027-01-02). These places come from
// Thales, Otis, International Schools Partnership and Manulife listings; the rest must still be fetched and judged from the page.
describe('Workday listing places: abroad, or still to be read', () => {
  it.each(['Toronto, Ontario', 'Bangalore, India', 'London, United Kingdom'])('%s is abroad', (l) => {
    expect(classifyLocation(l)).toBe('non_us')
  })
  it.each(['3 Locations', 'Rome, NY', 'Remote - US', 'Austin, TX', 'Hartford, Connecticut', 'US-GA-Atlanta', 'Boston', 'Bordeaux', 'Crawley'])('%s is read (a bare town is judged from its page)', (l) => {
    expect(classifyLocation(l)).not.toBe('non_us')
  })
})
