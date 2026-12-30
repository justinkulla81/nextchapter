import { describe, expect, it } from 'vitest'
import { parseJobPostingLd } from '@/lib/jobs/gov-feed-core'

// Radancy career sites (Terracon, Saia, Kaiser Permanente, University Health, Akron Children's, Revvity; 2026-12-30 check) write
// raw tabs inside the JobPosting description, which JSON.parse refuses, so every such page was filed as "no job posting".
describe('JobPosting JSON-LD with raw control characters', () => {
  const block = (desc: string) => `<script type="application/ld+json">{"@context":"http://schema.org","@type":"JobPosting","datePosted":"2026-11-17",
"title":"Driller/Exploration Team Member IV","description":"${desc}","hiringOrganization":{"@type":"Organization","name":"Terracon"},
"jobLocation":{"@type":"Place","address":{"@type":"PostalAddress","addressLocality":"Niles","addressRegion":"IL","addressCountry":"US"}}}</script>`

  it('reads a block whose description holds a raw tab', () => {
    const p = parseJobPostingLd(block('<li>Tasks:</li>o\tDemonstrate an ability to problem solve'))
    expect(p).toMatchObject({ title: 'Driller/Exploration Team Member IV', state: 'IL', location: 'Niles, IL', employer: 'Terracon' })
    expect(p?.description).toContain('Demonstrate an ability to problem solve')
  })

  it('still reads valid blocks and ignores broken ones', () => {
    expect(parseJobPostingLd(block('Plain text'))?.state).toBe('IL')
    expect(parseJobPostingLd('<script type="application/ld+json">{"@type":"JobPosting","title":</script>')).toBeNull()
  })
})
