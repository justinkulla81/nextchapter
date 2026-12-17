import { describe, expect, it } from 'vitest'
import robots from '@/app/robots'

// Owner decision 2026-11-29: training-only crawlers are disallowed; answer and search fetchers stay welcome.
describe('robots.txt crawler groups', () => {
  const rules = [robots().rules].flat()
  const groupFor = (bot: string) => rules.filter((r) => [r.userAgent].flat().includes(bot))

  it.each(['GPTBot', 'CCBot', 'Amazonbot', 'Bytespider', 'ClaudeBot', 'anthropic-ai', 'meta-externalagent', 'Applebot-Extended', 'cohere-ai'])('%s is in exactly one group, disallowed everywhere', (bot) => {
    const groups = groupFor(bot)
    expect(groups).toHaveLength(1)
    expect(groups[0].disallow).toBe('/')
  })

  it.each(['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'meta-externalfetcher', 'Google-Extended', 'Applebot', 'Bingbot'])('%s stays allowed', (bot) => {
    const groups = groupFor(bot)
    expect(groups).toHaveLength(1)
    expect(groups[0].allow).toBe('/')
  })
})
