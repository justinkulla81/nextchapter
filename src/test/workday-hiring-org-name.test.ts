import { it, expect } from 'vitest'
import { cleanHiringOrg } from '@/lib/jobs/board-discovery'
it('strips Workday legal-entity codes from a hiring organization name (2026-12-31)', () => {
  for (const [a, b] of [['100 Panera, LLC', 'Panera, LLC'], ['Advance Stores Company Inc (500)', 'Advance Stores Company Inc'], ['Vicar Operating, Inc. dba VCA', 'VCA'], ['CH10 - BJB Bank Julius Baer & Co. Ltd.', 'BJB Bank Julius Baer & Co. Ltd.'], ['1002 Columbia Brands USA, LLC.', 'Columbia Brands USA, LLC.'], ['CIE_101 Beneva Inc.', 'Beneva Inc.'], ['LE001 MarketStar QOZ Business LLC', 'MarketStar QOZ Business LLC'], ['OU421 Vivicta Oy', 'Vivicta Oy'], ['TH10 Electrolux Thailand Co. Ltd.', 'Electrolux Thailand Co. Ltd.'], ['McGill University', 'McGill University'], ['GN A/S', 'GN A/S'], ['RATP EPIC', 'RATP EPIC'], ['3M Company', '3M Company']]) expect(cleanHiringOrg(a)).toBe(b)
})
