import { describe, expect, it } from 'vitest'
import { pitchConstraints, pitchOffers } from '@/lib/crm/pitch'

const now = new Date('2026-12-04')

describe('what we pitch and what stands in the way', () => {
  it('outplacement leads get outplacement, coaching and the platform', () => {
    expect(pitchOffers({ pipelineKey: 'outplacement', text: 'Acme Corp', contactCount: 0, now })).toEqual(['PLATFORM', 'COACHING', 'OUTPLACEMENT'])
  })
  it('reads the lead for training, data and career pivot', () => {
    expect(pitchOffers({ pipelineKey: 'grants', text: 'Reskilling grant for dislocated workers with labor market research', contactCount: 1, now }))
      .toEqual(['PLATFORM', 'TRAINING', 'CAREER_PIVOT', 'DATA'])
  })
  it('pitches nothing in pipelines where we do not sell', () => {
    expect(pitchOffers({ pipelineKey: 'job_seekers', text: 'training', contactCount: 0, now })).toEqual([])
  })
  it('names partners, passed deadlines, money and missing contacts', () => {
    expect(pitchConstraints({
      pipelineKey: 'grants', text: '', eligibility: 'NONPROFIT_ONLY', deadline: new Date('2026-10-01'), contactCount: 0, now,
    })).toEqual(['Nonprofits only: apply through a nonprofit partner', 'Deadline passed: pitch the winner as a subcontractor', 'No named contact yet'])
    expect(pitchConstraints({ pipelineKey: 'workforce_opportunities', text: '', moneyKind: 'AWARDED', level: 'STATE', contactCount: 2, now }))
      .toEqual(['Money already awarded: pitch the grantee as a subcontractor', 'Statewide: needs a state agency sponsor'])
  })
})
