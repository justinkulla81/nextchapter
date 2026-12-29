import { describe, expect, it } from 'vitest'
import { ALL_SKILL_TERMS, SKILL_TERMS, extractTopSkills } from '@/lib/companies/skills-extraction'

const terms = (text: string) => extractTopSkills([text], ALL_SKILL_TERMS.length).map((s) => s.term)

describe('extractTopSkills', () => {
  it('finds every hand-written term in any case, and never inside a longer word', () => {
    for (const term of SKILL_TERMS) {
      expect(terms(`We need (${term.toUpperCase()}), daily`)).toContain(term)
      expect(terms(`x${term}x`)).not.toContain(term)
    }
  })
  it('counts postings, not mentions', () => {
    expect(extractTopSkills(['sql sql sql', 'python', 'python'], 2)).toEqual([{ term: 'python', count: 2 }, { term: 'sql', count: 1 }])
  })
})
