import { describe, expect, it } from 'vitest'
import { afterLayoffSourceFromUrl } from '@/lib/marketing/after-layoff-source'
import { unemploymentStates, unemploymentStep } from '@/lib/marketing/unemployment-start'

describe('the unemployment question on /after-a-layoff', () => {
  it('has a filing link for every state', () => {
    const states = unemploymentStates()
    expect(states.length).toBeGreaterThanOrEqual(51)
    expect(states.filter((s) => !s.fileUrl).map((s) => s.code)).toEqual([])
  })
  it('writes the first plan step for the answer and state', () => {
    expect(unemploymentStep('ui-not-filed', 'OH')).toMatch(/^File for unemployment this week with .+https:.+Ohio pays up to \$/)
    expect(unemploymentStep('ui-unsure', 'OH')).toContain('the state decides')
    expect(unemploymentStep('ui-filed', '')).toContain('certify')
  })
  it('leaves the plan alone with no answer, no state, or another page’s answer', () => {
    expect(unemploymentStep('', 'OH')).toBeNull()
    expect(unemploymentStep('ui-not-filed', '')).toBeNull()
    expect(unemploymentStep('laid-off', 'OH')).toBeNull()
  })
})

describe('where an /after-a-layoff lead came from', () => {
  it('reads the tag off the address, and is LinkedIn without one', () => {
    expect(afterLayoffSourceFromUrl('https://launchyournextchapter.com/after-a-layoff?utm_source=Jane-D')).toBe('after-a-layoff:jane-d')
    expect(afterLayoffSourceFromUrl('https://launchyournextchapter.com/after-a-layoff')).toBe('after-a-layoff:li')
    expect(afterLayoffSourceFromUrl(null)).toBe('after-a-layoff:li')
  })
})
