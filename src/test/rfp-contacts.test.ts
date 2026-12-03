import { describe, expect, it } from 'vitest'
import { cleanContact, contactsFromText, grantsGovContact, isPersonalEmailFor, notesWithRef, parseContactLine } from '@/lib/crm/rfp-contacts-core'

describe('RFP contacts: people only, their own mailbox only', () => {
  it('keeps a named person with their own address', () => {
    expect(parseContactLine('Contact: Marla Rye, Executive Director · mrye@workforceessentials.com · (931) 905-3504 · https://nm-wb.com/x (read by the research API, not checked by hand)'))
      .toEqual([{ fullName: 'Marla Rye', title: 'Executive Director', email: 'mrye@workforceessentials.com', phone: '(931) 905-3504' }])
    expect(parseContactLine('Contact: VJ Brown, Program Director · vjbrown@rcfdenver.org · https://rcfdenver.org/a.pdf')[0].email).toBe('vjbrown@rcfdenver.org')
    expect(parseContactLine('Contact: Jan Whiting, Grant Program Manager · jan.whiting@wdc.idaho.gov · 208.488.7562')[0]).toMatchObject({ fullName: 'Jan Whiting', phone: '208.488.7562' })
  })

  it('files the person but drops a shared mailbox', () => {
    expect(parseContactLine('Contact: Jennifer Watson, Procurement Coordinator · esdgpbids@esd.wa.gov · https://careerconnectwa.org/x'))
      .toEqual([{ fullName: 'Jennifer Watson', title: 'Procurement Coordinator', email: null, phone: null }])
    expect(parseContactLine('Contact: Eric Beane, President & Chief Operating Officer · info@raiseus.ai')[0].email).toBeNull()
    expect(parseContactLine('Contact: Hashiah Brown · bids@passaiccountynj.org · (973) 247-3300')[0]).toMatchObject({ email: null, phone: '(973) 247-3300' })
  })

  it('drops teams, offices and "none"', () => {
    expect(parseContactLine('Contact: Challenge Team · CaregiverAI@acl.hhs.gov')).toEqual([])
    expect(parseContactLine('Contact: WisTRAIN Team · [email protected] · https://dwd.wisconsin.gov')).toEqual([])
    expect(parseContactLine('Contact: none published')).toEqual([])
    expect(parseContactLine('Contact: Sourcing Team · sourcing@drkfoundation.org')).toEqual([])
  })

  it('splits two names joined by "or"', () => {
    expect(parseContactLine('Contact: Leslie J. Williams or Debra Vaughn · ccwib@ccwib.com').map((c) => c.fullName)).toEqual(['Leslie J. Williams', 'Debra Vaughn'])
    expect(parseContactLine('Contact: Henry Mack, Ed.D. (or Taylor Stockton), Assistant Secretary · https://www.dol.gov/x')).toEqual([{ fullName: 'Henry Mack', title: 'Assistant Secretary', email: null, phone: null }])
  })

  it('pairs each name with its own address and ignores phrases', () => {
    expect(parseContactLine('Contact: Bill Dowling / Glen McNeill · wdowling@kitsap.gov / gsmcneill@kitsap.gov · 360-337-4789').map((c) => c.email)).toEqual(['wdowling@kitsap.gov', 'gsmcneill@kitsap.gov'])
    expect(parseContactLine('Contact: Not specified in document · 706-653-4529')).toEqual([])
    expect(parseContactLine('Contact: Chris Schmidt, OSTI staff (title not shown); press contact Patrice Gist, patrice.gist@commerce.nc.gov · chris.schmidt@commerce.nc.gov · (919) 814-4600'))
      .toEqual([{ fullName: 'Chris Schmidt', title: 'OSTI staff', email: 'chris.schmidt@commerce.nc.gov', phone: '(919) 814-4600' }])
    expect(parseContactLine('Contact: Tina Jackson, Ph.D., Assistant Commissioner · 512-427-6101 (THECB main)')[0]).toMatchObject({ title: 'Assistant Commissioner', phone: '512-427-6101' })
  })

  it('a first name that is also a word is still a person', () => {
    expect(cleanContact({ name: 'Grant Miller', email: 'gmiller@x.org' })).toMatchObject({ fullName: 'Grant Miller', email: 'gmiller@x.org' })
  })

  it('reads the Grants.gov synopsis contact', () => {
    expect(grantsGovContact({ agencyContactName: 'Megan A Deluca\nGrantor', agencyContactEmail: 'megan.a.deluca.civ@army.mil', agencyContactPhone: '443-223-1648' }))
      .toEqual({ fullName: 'Megan A Deluca', title: 'Grantor', email: 'megan.a.deluca.civ@army.mil', phone: '443-223-1648' })
    expect(grantsGovContact({ agencyContactName: 'Joseph  Perez\nProgram Analyst', agencyContactEmail: 'grantapplicationquestions@usda.gov', agencyContactPhone: '202-445-5402' }))
      .toEqual({ fullName: 'Joseph Perez', title: 'Program Analyst', email: null, phone: '202-445-5402' })
    expect(grantsGovContact({ agencyContactName: 'U.S. National Science Foundation', agencyContactEmail: 'grantsgovsupport@nsf.gov' })).toBeNull()
  })

  it('finds a named contact in bid document text, and does not guess', () => {
    const doc = `All questions must be submitted in writing to:\nRebecca Moder, Procurement Officer\nWest Central Job Partnership\nrmoder@wcjp.org\n(724) 347-7855 x313\nProposals may also be mailed to bids@wcjp.org.`
    expect(contactsFromText(doc)).toEqual([{ fullName: 'Rebecca Moder', title: 'Procurement Officer', email: 'rmoder@wcjp.org', phone: '(724) 347-7855 x313' }])
    expect(contactsFromText('Questions: Board Office, jsmith@board.org')).toEqual([])
  })

  it('email belongs to the name', () => {
    expect(isPersonalEmailFor('john.w.barr@illinois.gov', 'John Barr')).toBe(true)
    expect(isPersonalEmailFor('nygep@esd.ny.gov', 'Toby Garcia')).toBe(false)
  })

  it('adds the RFP line once', () => {
    const r = { title: 'Title I services', url: 'https://x.org/rfp.pdf', deadline: new Date('2026-12-15'), source: 'board bid' }
    const once = notesWithRef('Met at NAWB', r)
    expect(once).toBe('Met at NAWB\nRFP contact (board bid): Title I services (due 2026-12-15) — https://x.org/rfp.pdf')
    expect(notesWithRef(once, r)).toBeNull()
  })
})

describe('RFP contacts: form labels are not people (2026-12-03)', () => {
  it('drops form text and strips "Attention"', () => {
    for (const n of ['Proposals To', 'Request For Proposals', 'Registration Form', 'Labor Purchase', 'Doj Oig', 'Information Security And Privacy']) expect(cleanContact({ name: n }), n).toBeNull()
    expect(cleanContact({ name: 'Attention Amber Columbo' })?.fullName).toBe('Amber Columbo')
  })
})
