import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/crucible/proof-data', () => ({
  loadCrucibleProof: async () => ({
    displayName: 'Jordan R.',
    trackLabel: 'Not sure yet',
    score: 82,
    band: 'Ready to hire',
    earnedBadge: true,
    badgeName: 'AI judgment: business',
    skills: [
      { key: 'judgment', label: 'Judgment', level: 85 },
      { key: 'aiFluency', label: 'AI fluency', level: 70 },
      { key: 'communication', label: 'Communication', level: null },
      { key: 'workEthic', label: 'Work ethic', level: 60 },
    ],
  }),
}))

// The share preview once failed in production with a 500: the image
// renderer needs display:flex on any box with more than one child.
describe('proof page preview image', () => {
  it('renders a PNG for a published proof', async () => {
    const { default: Image } = await import('@/app/noexperience/p/[slug]/opengraph-image')
    const res = await Image({ params: Promise.resolve({ slug: 'abcdefgh' }) })
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.subarray(1, 4).toString()).toBe('PNG')
  }, 30000)
})
