import 'server-only'
import { prisma } from '@/lib/prisma'
import { memoTtl } from '@/lib/db/heavy'
import { trackedMarketCodes } from './org-markets-rules'
import type { SimpleViewSignals } from './simple-view'

// What Simple view decides by (simple-view.ts): five indexed counts on institutionId, read only when Simple view is on and held
// 10 minutes per organization and server, so the navigation does not count on every page. Each count returns one number (~50 B):
// at most a few hundred reads a day, well under 0.001 GB.
export const loadSimpleViewSignals = memoTtl(
  10 * 60_000,
  (institutionId: string, _enabledFeatures: unknown, _orgType: string | null) => institutionId,
  async (institutionId: string, enabledFeatures: unknown, orgType: string | null): Promise<SimpleViewSignals> => {
    const where = { institutionId }
    const [memberCompanies, partners, referrals, layoffResponses, introductions] = await Promise.all([
      prisma.memberCompany.count({ where }).catch(() => 1),
      prisma.ecosystemPartner.count({ where }).catch(() => 1),
      prisma.partnerReferral.count({ where }).catch(() => 1),
      prisma.rapidResponse.count({ where }).catch(() => 1),
      prisma.relocatorHandoff.count({ where }).catch(() => 1),
    ])
    // A failed count reads as 1, so a database hiccup never hides a page someone uses.
    return { memberCompanies, partners, referrals, layoffResponses, introductions, trackedMarkets: trackedMarketCodes(enabledFeatures, orgType).length }
  },
)
