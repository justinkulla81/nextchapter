/**
 * Repair of grant and funder amounts stored without their units (owner approved 2026-11-30).
 *
 * The old parseCheckSize stopped at the first comma, so "$25,000" was stored as 25 and "$17,000,000" as 17, on ~430
 * opportunities and ~160 funder profiles. Pure: a row is repaired from a source text only when the OLD parser, run on that
 * text, reproduces exactly the numbers stored — proof the text is where they came from. Otherwise the broken side
 * (a value from 1 to 999) is cleared to unknown rather than guessed. Tested in src/test/crm-import-parse.test.ts.
 */
import { parseCheckSize } from './parse'

/** The parser as it was before 2026-11-30, kept only to prove a source text matches a stored value. */
export function legacyParseCheckSize(v: string | null | undefined): { min: number | null; max: number | null } {
  if (!v) return { min: null, max: null }
  const nums: number[] = []
  const re = /\$\s*([\d.]+)\s*([KkMm])?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(String(v))) !== null) {
    const n = parseFloat(m[1])
    if (Number.isNaN(n)) continue
    const mult = m[2]?.toLowerCase() === 'm' ? 1_000_000 : m[2]?.toLowerCase() === 'k' ? 1_000 : 1
    nums.push(Math.round(n * mult))
  }
  if (nums.length === 0) return { min: null, max: null }
  if (nums.length === 1) return /up to|max|≤|under/i.test(String(v)) ? { min: null, max: nums[0] } : { min: nums[0], max: nums[0] }
  return { min: Math.min(...nums), max: Math.max(...nums) }
}

const broken = (n: number | null) => n != null && n >= 1 && n <= 999
/** Under $1,000 is a broken unit; over the integer column's limit (~$2.1B) is a national program total, not an award: unknown. */
const INT_MAX = 2_147_483_647
const clean = (n: number | null) => (n == null || n < 1000 || n > INT_MAX ? null : n)

export interface AmountFix { min: number | null; max: number | null; how: 'REPARSED' | 'CLEARED' }

/** The corrected pair for one stored pair, given candidate source texts in order of trust. */
export function repairAmounts(stored: { min: number | null; max: number | null }, sources: (string | null | undefined)[]): AmountFix {
  for (const s of sources) {
    if (!s) continue
    const old = legacyParseCheckSize(s)
    if (old.min === stored.min && old.max === stored.max) {
      const next = parseCheckSize(s)
      return { min: clean(next.min), max: clean(next.max), how: 'REPARSED' }
    }
  }
  return { min: broken(stored.min) ? null : stored.min, max: broken(stored.max) ? null : stored.max, how: 'CLEARED' }
}
