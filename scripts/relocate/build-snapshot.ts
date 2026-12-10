// Builds the cities-that-pay-you-to-move snapshot once, outside the monthly cron (which runs it in /api/cron/rankings?run=b).
// Run: node --env-file=.env.local --conditions=react-server --import tsx scripts/relocate/build-snapshot.ts
import { buildRelocatePlaces } from '@/lib/relocate/build'
import { prisma } from '@/lib/prisma'

buildRelocatePlaces()
  .then((r) => console.log(JSON.stringify(r)))
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
