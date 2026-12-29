// CI's dependency audit (CASA 6.1.1): shipped (non-dev) dependencies must have no high or critical advisories.
// Same rule as `npm audit --omit=dev --audit-level=high`, with one exception list: advisories the owner accepted for a
// short time, each with an expiry date. Past its date an advisory fails CI again. Keep the list empty when nothing is waiting.
import { execSync } from 'node:child_process'

const ACCEPTED = {}

let out
try { out = execSync('npm audit --omit=dev --json', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) } catch (e) { out = e.stdout }
const report = JSON.parse(out)
const today = new Date().toISOString().slice(0, 10)
const bad = []
for (const [pkg, v] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of v.via) {
    if (typeof via !== 'object' || !['high', 'critical'].includes(via.severity)) continue
    const id = via.url?.split('/').pop()
    const until = ACCEPTED[id]
    if (until && today <= until) { console.log(`accepted until ${until}: ${id} (${pkg}) ${via.title}`); continue }
    bad.push(`${via.severity}: ${id} (${pkg}) ${via.title}${until ? ` — accepted until ${until}, now expired` : ''}`)
  }
}
if (bad.length) { console.error([...new Set(bad)].join('\n')); process.exit(1) }
console.log('No high or critical advisories outside the accepted list.')
