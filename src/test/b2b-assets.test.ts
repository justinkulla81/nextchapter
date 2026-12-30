import { describe, expect, it } from 'vitest'
import { B2B_ASSETS, isB2bAssetKey } from '@/lib/marketing/b2b-assets'

describe('B2B assets', () => {
  it('points every asset at a page on this site', () => {
    for (const a of Object.values(B2B_ASSETS)) expect(a.href.startsWith('/')).toBe(true)
  })
  it('rejects an unknown asset key', () => {
    expect(isB2bAssetKey('nope')).toBe(false)
  })
})
