import { beforeEach, describe, expect, it, vi } from 'vitest'

const { visits, market } = vi.hoisted(() => ({ visits: vi.fn(), market: vi.fn() }))
vi.mock('@/lib/prisma', () => ({
  prisma: { candidateVisitDay: { count: visits }, outreachLog: { count: async () => 1 }, supportNetworkContact: { count: async () => 3 } },
}))
vi.mock('@/lib/profile/addressable-market', () => ({ loadAddressableMarket: market }))
import { loadOfferSignals } from './signals'

const now = new Date('2026-12-22T14:30:00Z')
const member = { id: 'c1', registrationCompletedAt: new Date('2026-11-22T14:30:00Z') }

describe('loadOfferSignals', () => {
  beforeEach(() => {
    visits.mockReset()
    market.mockReset().mockResolvedValue({ marketReady: true, local: 12, role: { label: 'Analyst' }, placeLabel: 'Ohio' })
  })

  it('never looks up the market of a member who has not been here in 14 days', async () => {
    visits.mockResolvedValue(0)
    expect(await loadOfferSignals(member, now)).toBeNull()
    expect(market).not.toHaveBeenCalled()
  })

  it('reads only the size of the market for a member who has', async () => {
    visits.mockResolvedValue(2)
    expect(await loadOfferSignals(member, now)).toEqual({
      openRoles: 12, roleLabel: 'Analyst', placeLabel: 'Ohio', outreachLast14: 1, contacts: 3, tenureDays: 30, activeRecently: true,
    })
    expect(market).toHaveBeenCalledWith('c1', { sizeOnly: true })
  })
})
