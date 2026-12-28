import { describe, expect, it } from 'vitest'
import { isJunkCompanyName, stripFilerTail } from '@/lib/companies/junk-company-name'

// Owner, 2026-12-20: "Stop the feeds from creating junk company names again". The junk names are the ones that held postings or layoffs
// on 2026-12-20; the real names are real employers in production made of the same ordinary words.
describe('isJunkCompanyName', () => {
  it.each([
    'Corporate', 'Corporate Office', 'Headquarters', 'remote work', 'Hybrid', 'Super', 'Inter', 'Company', 'Our Client', 'the Client',
    'Confidential', 'Confidential Employer', 'Company Confidential', 'Artificial Intelligence Company', 'Commercial/Industrial HVAC',
    'Accounting/Finance', 'HVAC', 'Technology', 'Transportation', 'Fortune 500', 'Manufacturing Company', 'Accounting Firm', 'Law firm',
    'Local Law Firm', 'Real Estate company', 'Global Real Estate firm', 'A global logistics company', 'Fast-growing software company',
    'Leading Utilities Organization', 'Healthcare technology startup', 'Insurance defense law firm', 'Non-Profit Organization', '',
  ])('%s is not an employer', (name) => {
    expect(isJunkCompanyName(name)).toBe(true)
  })

  it.each([
    'Defense Logistics Agency', 'American International Group', 'National Life Group', 'Premier Health', 'Global Industrial',
    'CARE International', 'CARE', 'Fast Company', 'Agency Insurance Company', 'National Life Insurance Company', 'Regional Finance',
    'Life Care', 'Public', 'Real', 'Known', 'The Aerospace', 'Health Care Services Corporation', 'General Insurance Company, Inc.',
    'Corporate Hiring Solutions', 'Super Micro', 'National Aquarium', 'Heidi Health', 'Merlin Labs', 'Lloyd Staffing', 'Banco Inter',
    'D.R. Horton', 'Remote Career', 'Orange Business', 'United Electric Company',
  ])('%s is an employer', (name) => {
    expect(isJunkCompanyName(name)).toBe(false)
  })
})

describe('stripFilerTail', () => {
  it.each([
    ['Applied Materials Inc /De', 'Applied Materials Inc'],
    ['Babcock International Group PLC/ADR', 'Babcock International Group PLC'],
    ['Toyota Motor Corp/', 'Toyota Motor Corp'],
    ['Accendra Health Inc/Va/', 'Accendra Health Inc'],
    ['Zealand Pharma A/S/Adr', 'Zealand Pharma A/S'],
    ['FNB Corp/Pa/', 'FNB Corp'],
  ])('%s -> %s', (raw, clean) => {
    expect(stripFilerTail(raw)).toBe(clean)
  })

  it.each(['Arlington/Roe', 'Comm/Net', 'KidStrong NJ/CT/DE', 'Turn/River', 'Applied Materials'])('%s stays as written', (name) => {
    expect(stripFilerTail(name)).toBe(name)
  })
})
