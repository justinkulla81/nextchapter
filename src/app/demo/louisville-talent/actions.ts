'use server'

import { ensureMarketTrack, type MarketLoad } from '@/lib/demo/louisville-talent-data'

/**
 * One tracked market for the demo's picker. A stored market is a primary-key read; a metro no one has asked for in 12 hours is built
 * (one build at a time per metro, shared by every visitor), so a burst of requests costs one build.
 */
export async function loadMarketAction(cbsa: string): Promise<MarketLoad> {
  if (typeof cbsa !== 'string' || !/^\d{5}$/.test(cbsa)) return { status: 'unknown' }
  try {
    return await ensureMarketTrack(cbsa)
  } catch (e) {
    console.error('louisville demo market load failed', cbsa, e)
    return { status: 'building' }
  }
}
