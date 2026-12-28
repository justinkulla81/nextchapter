import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { priceFor } from '@/lib/ai-spend/price'

// Every model call the app makes goes through getAnthropicClient() (src/lib/anthropic.ts), which reserves its worst-case cost
// before it is sent (src/lib/ai-spend/user-scope.ts). This fails CI when a file reaches the Anthropic API any other way.
//
// Reviewed exemptions (each needs the owner's OK to add to):
//   - src/lib/anthropic.ts: the instrumented client itself.
//   - src/app/api/admin/ops-fetch/route.ts: the owner-approved admin proxy for Message Batches jobs (CLAUDE.md "Census and
//     BLS API keys"), run by hand from a session for owner-approved batches only, never on a request path.
// The SDK's helpers (@anthropic-ai/sdk/helpers/zod: output schemas) make no calls and may be imported anywhere.
// scripts/ is outside src: those run in sessions, not in production.

const ROOT = path.resolve(__dirname, '..')
const SDK_VALUE_IMPORT_ALLOWED = new Set(['lib/anthropic.ts'])
const RAW_HOST_ALLOWED = new Set(['app/api/admin/ops-fetch/route.ts'])

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) {
      if (name === 'node_modules' || name === 'test') continue
      files(p, out)
    } else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

const sources = files(ROOT).map((p) => ({ rel: path.relative(ROOT, p).split(path.sep).join('/'), text: readFileSync(p, 'utf8') }))

describe('model call sites', () => {
  it('only src/lib/anthropic.ts builds an Anthropic client or imports the SDK as a value', () => {
    const offenders = sources
      .filter((f) => !SDK_VALUE_IMPORT_ALLOWED.has(f.rel))
      .filter((f) => /new\s+Anthropic\s*\(/.test(f.text) || /import\s+(?!type\b)[^'"]*?\bfrom\s+['"]@anthropic-ai\/sdk(?!\/helpers\/)[^'"]*['"]/.test(f.text) || /require\(\s*['"]@anthropic-ai\/sdk/.test(f.text))
      .map((f) => f.rel)
    expect(offenders, 'Use getAnthropicClient() from @/lib/anthropic (and `import type` for SDK types)').toEqual([])
  })

  it('nothing calls the Anthropic API host directly', () => {
    const offenders = sources.filter((f) => !RAW_HOST_ALLOWED.has(f.rel) && /api\.anthropic\.com/.test(f.text)).map((f) => f.rel)
    expect(offenders).toEqual([])
  })

  it('every model the code names has a price (an unpriced model is refused at run time)', () => {
    const userAgents = new Set(['claude-searchbot', 'claude-user', 'claude-web'])
    const models = new Set<string>()
    for (const f of sources) for (const m of f.text.matchAll(/['"`](claude-(?:opus|sonnet|haiku|fable|mythos)-[a-z0-9-]+)['"`]/g)) models.add(m[1])
    const unpriced = [...models].filter((m) => !userAgents.has(m) && !priceFor(m))
    expect(unpriced).toEqual([])
  })
})
