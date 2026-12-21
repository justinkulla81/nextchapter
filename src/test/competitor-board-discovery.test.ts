import { describe, it, expect } from 'vitest'
import { candidateBoardUrls, detectBoardPlatform, siteHost, sitesToCheck } from '@/lib/vision/competitor-board-discovery-core'

describe('detectBoardPlatform', () => {
  it('knows each platform by the assets its pages load', () => {
    expect(detectBoardPlatform('<script src="https://cdn.getro.com/assets/_next/static/x.js"></script>')).toBe('GETRO')
    expect(detectBoardPlatform("url('https://cdn-customers.getro.com/georgetown/images/bg.jpg')")).toBe('GETRO')
    expect(detectBoardPlatform('<img src="https://assets.cavuno.com/board_logo/abc.webp">')).toBe('CAVUNO')
    expect(detectBoardPlatform('<script>window.$jBoard = {"team":{}}</script>')).toBe('JBOARD')
    expect(detectBoardPlatform('<a href="https://www.indeed.com">Jobs</a>')).toBeNull()
  })
})

describe('candidateBoardUrls', () => {
  it('takes job-board links from the home page, then guesses jobs. and careers.', () => {
    const html = `
      <a href="https://careers.workinba.com/jobs">Find a job</a>
      <a href="https://campustulsa.getro.com">Internships</a>
      <a href="https://www.getro.com">Getro</a>
      <a href="https://acme.wd5.myworkdayjobs.com/External">Acme jobs</a>
      <a href="https://www.indeed.com/jobs?q=tulsa">Indeed</a>
      <a href="/about">About</a>
      <a href="https://www.facebook.com/x">Facebook</a>`
    expect(candidateBoardUrls(html, 'https://www.example-edc.org/')).toEqual([
      'https://careers.workinba.com', 'https://campustulsa.getro.com', 'https://jobs.example-edc.org', 'https://careers.example-edc.org',
    ])
  })
  it('never offers the site itself', () => {
    expect(candidateBoardUrls('<a href="https://jobs.example.org/">x</a>', 'https://jobs.example.org')).toEqual([])
  })
})

describe('siteHost and sitesToCheck', () => {
  it('keys a site by its host without www', () => {
    expect(siteHost('www.Peoria.org/about')).toBe('peoria.org')
    expect(siteHost('not a url')).toBeNull()
  })
  it('checks never-checked sites first, then the oldest, and skips the recent and duplicates', () => {
    const now = Date.UTC(2026, 11, 10)
    const day = 24 * 3600_000
    const last = new Map([['b.org', new Date(now - 40 * day)], ['c.org', new Date(now - 5 * day)], ['d.org', new Date(now - 60 * day)]])
    const due = sitesToCheck([{ site: 'b.org' }, { site: 'c.org' }, { site: 'a.org' }, { site: 'd.org' }, { site: 'a.org' }], last, 30 * day, now)
    expect(due.map((s) => s.site)).toEqual(['a.org', 'd.org', 'b.org'])
  })
})
