/**
 * Runs the chamber prospect refresh by hand (the chamber-prospects cron runs it weekly):
 *
 *   npx tsx --conditions=react-server scripts/chambers/refresh.ts [--force-irs]
 *
 * --force-irs reads the IRS file even when the last read is under 28 days old.
 */
import { prisma } from '../../src/lib/prisma'
import { refreshChamberProspects } from '../../src/lib/chambers/refresh'

refreshChamberProspects({ forceIrs: process.argv.includes('--force-irs') })
  .then((s) => console.log(s))
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
