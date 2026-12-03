/**
 * Recomputes every CRM priority score now, the same job the nightly crm-scores cron runs (src/lib/crm/recompute-scores.ts).
 *
 *   npm run crm:score              # dry run: prints the new top 10
 *   npm run crm:score -- --commit
 */
import { recomputeCrmScores } from '../../src/lib/crm/recompute-scores'

const commit = process.argv.includes('--commit')
recomputeCrmScores({ commit }).then((r) => {
  console.log(`${commit ? 'Written' : 'Dry run'}: ${r.opportunities} opportunities, ${r.people} people, ${r.organizations} organizations in ${r.ms} ms`)
  for (const t of r.top) console.log(`  ${String(t.score).padStart(5)}  ${t.title.slice(0, 60)}  (${t.why})`)
}).catch((e) => { console.error(e); process.exit(1) })
