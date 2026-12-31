import { US_STATES } from '@/lib/constants/us-states'

// A place as people type it ("GA", "Georgia", "Louisville, KY", "Louisville Kentucky") against locations as employers write them, which
// name the state either way: of the live jobs in Louisville, 3,887 say "Louisville, KY" and 746 "Louisville, Kentucky" (2026-12-31).
// Pure: the patterns are Postgres regular expressions, read by public-board.ts.

export interface TypedPlace {
  /** Null when only a state was typed. */
  city: string | null
  code: string
  name: string
  /** Case-insensitive. State only: the state's name, where it means the state. City and state: the two side by side, either spelling, either order. */
  pattern: string
}

// Longest name first, so "West Virginia" is not read as a city called West in Virginia.
const BY_LENGTH = [...US_STATES].sort((a, b) => b.name.length - a.name.length)
const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * A state's name is also part of other places: Kansas City, MO; Washington, DC; West Virginia; Indiana, PA. The name counts unless another
 * state's code comes right after it.
 */
function namePattern(code: string, name: string): string {
  const also = code === 'KS' ? '(?! city,? (mo\\M|missouri))' : code === 'WA' ? '(?!,? (dc\\M|d\\.c|district))' : ''
  return `(?<!west )\\m${name}\\M(?!( city)?,\\s*(?!(${code}|US)\\M)([a-z]{2}\\M|d\\.c))${also}`
}

export function typedPlace(typed: string): TypedPlace | null {
  const text = typed.replace(/\bD\.\s?C\.?$/i, 'DC').replace(/^[\s,]+|[\s,]+$/g, '')
  const lower = text.toLowerCase()
  for (const { code, name } of BY_LENGTH) {
    for (const spelling of [name.toLowerCase(), code.toLowerCase()]) {
      if (lower === spelling) return { city: null, code, name, pattern: code === 'DC' ? 'district of columbia|\\mD\\.C\\.?' : namePattern(code, name) }
      if (!lower.endsWith(spelling)) continue
      const before = text.slice(0, -spelling.length)
      const city = before.replace(/[\s,]+$/, '')
      if (city === before || !city) continue
      const c = escapeRegex(city)
      const state = `(${code}|${name}${code === 'DC' ? '|D\\.C\\.?' : ''})`
      return { city, code, name, pattern: `\\m${c}[ ,/-]+${state}(\\M|$|[^[:alnum:]])|\\m${state}\\s?[-–_]\\s?${c}\\M` }
    }
  }
  return null
}

/** The code as a state, not the word "in" or "or": in capitals anywhere, or after a comma. The first is case-sensitive, the second is not. */
export const codePatterns = (code: string): [string, string] => [`\\m${code}\\M`, `,\\s*${code}\\M`]
