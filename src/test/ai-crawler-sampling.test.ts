import { describe, expect, it } from 'vitest'
import { AI_CRAWLERS, AI_CRAWLER_SAMPLE, crawlerSampleWeight } from '@/lib/http/ai-crawlers'

const bot = (name: string) => AI_CRAWLERS.find((c) => c.bot === name)!

describe('AI crawler logging sample', () => {
  it('logs every fetch made for a person', () => {
    expect(crawlerSampleWeight(bot('ChatGPT-User'), 0.99)).toBe(1)
    expect(crawlerSampleWeight(bot('Claude-User'), 0)).toBe(1)
  })

  it('logs search and training crawlers 1 in AI_CRAWLER_SAMPLE, weighted to stand for the rest', () => {
    for (const name of ['OAI-SearchBot', 'ClaudeBot', 'PerplexityBot']) {
      expect(crawlerSampleWeight(bot(name), 0)).toBe(AI_CRAWLER_SAMPLE)
      expect(crawlerSampleWeight(bot(name), 1 / AI_CRAWLER_SAMPLE)).toBe(0)
      expect(crawlerSampleWeight(bot(name), 0.5)).toBe(0)
    }
  })

  it('keeps the expected total over many requests', () => {
    let total = 0
    for (let i = 0; i < 2000; i++) total += crawlerSampleWeight(bot('OAI-SearchBot'), i / 2000)
    expect(total).toBe(2000)
  })
})
