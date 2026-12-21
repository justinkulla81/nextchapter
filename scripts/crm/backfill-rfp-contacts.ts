/**
 * One-time backfill of RFP, grant and bid contacts into the CRM (src/lib/crm/rfp-contacts-backfill.ts). In production it runs
 * through /api/cron/rfp-contacts-backfill; this is for a machine that can reach the database directly.
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/crm/backfill-rfp-contacts.ts            dry run
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/crm/backfill-rfp-contacts.ts --commit   write
 */
import { prisma } from '@/lib/prisma'
import { backfillRfpContacts } from '@/lib/crm/rfp-contacts-backfill'

const commit = process.argv.includes('--commit')
backfillRfpContacts({ commit, bids: true })
  .then((r) => console.log(JSON.stringify(r, null, 1)))
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
