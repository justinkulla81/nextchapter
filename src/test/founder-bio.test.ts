import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Owner, 2026-12-30: TZP Group is a past role. Every bio says so.
it('names TZP Group only as a past role', () => {
  const files = execFileSync('git', ['grep', '-lI', 'Partner at TZP Group', '--', 'src', 'scripts', ':!src/test'], { encoding: 'utf8' }).trim().split('\n')
  expect(files.length).toBeGreaterThan(0)
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/(.{0,20})Partner at TZP Group/g)) expect(m[1], f).toMatch(/previously a $|former $/)
  }
})
