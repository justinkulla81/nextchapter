import { describe, expect, it } from 'vitest'
import { isPlausibleCompany, readLayoffHeadline } from '@/lib/warn/news-headline'

// Headline fragments filed as employers before 2026-12-19 (64 hidden or renamed by hand: prisma/manual/2026-12-19-headline-fragment-layoffs.sql).
const company = (h: string) => readLayoffHeadline(h)?.company

describe('headline fragments are not employers (2026-12-19)', () => {
  it('drops the verb a headline leaves on the name', () => {
    expect(company('German software giant SAP weighs cutting at least 10,000 jobs in AI restructuring')).toBe('SAP')
    expect(company('Goldman Sachs Ties 208,000 US Layoffs to AI')).toBe('Goldman Sachs')
    expect(company('Accenture launches plan to cut 950 Meta-linked jobs in Portugal')).toBe('Accenture')
    expect(company('Disney Reportedly Weighs Cutting Thousands of Jobs; Some Managers Given 20% Cost-Reduction Targets')).toBe('Disney')
    expect(company('EyePoint restructures again, cutting nearly 60% of workforce')).toBe('EyePoint')
  })
  it('takes the name after a description', () => {
    expect(company('British Gas owner Centrica cuts hundreds of jobs in Business unit')).toBe('Centrica')
    expect(company("Italy's Generali cuts around 800 jobs in Germany")).toBe('Generali')
    expect(company("Burbank's Roundabout Entertainment Cuts 81 Jobs")).toBe('Roundabout Entertainment')
    expect(company('Northfield-based Medline lays off 200 workers')).toBe('Medline')
  })
  it('keeps a possessive that is a company', () => {
    expect(company("SpaceX's AI group cuts 60 jobs")).toBe('SpaceX')
  })
  it('skips places, lone words, statistics, officials and unnamed owners', () => {
    for (const h of [
      'Greensboro eliminates 10 city positions',
      'Hungary to close consular office in Dhaka',
      'North Korea Abruptly lays off 300 workers',
      'EyePoint to Cut 59% of Remaining Workforce, Targets $45 Million in Annualized Savings',
      'Boeing to Cut 5% of Planemaking Workforce',
      'A Stack of 11 Michigan Layoff Notices Adds Up to 1,778 Auto Jobs',
      'Job cuts hit fastest pace since 2020 as IMF flags a stuck workforce',
      'Gov. Ivey winding down her time in office',
      "Kim's sister threatens to close the Swiss office in North Korea",
      'Fred Meyer’s Corporate Owner Weighs Closing Its Southeast Portland Headquarters',
    ]) expect(company(h), h).toBeUndefined()
  })
  it('isPlausibleCompany rejects the stored fragments and keeps real names', () => {
    for (const n of ['Singapore', 'N.J.', 'Nearly', 'Police', 'Where Did America', 'Rep. Smith', 'Proposed Labor Rule', 'Lowest October Level Since 2023']) expect(isPlausibleCompany(n), n).toBe(false)
    for (const n of ['Virgin Media O2', '3M', '7-Eleven', 'Monday.com', 'Bank of America', 'Deutsche Bank AG']) expect(isPlausibleCompany(n), n).toBe(true)
  })
})

describe('headlines that are not one employer’s layoff (2026-12-24)', () => {
  it('skips them', () => {
    for (const h of [
      'Christmas layoff wave hits Estonia, with over 1,200 jobs cut since November',
      'Christmas closing dates for council offices in Bude, Liskeard and St Ives',
      'Collective layoffs affect 2,542 workers in October, 29.5% less',
      'Attorney General Ellison shuts down fourth sham charity that misclassified stadium concession workers as volunteers',
      'Hollywood mogul David Ellison plans February layoffs to save $6 billion a year',
      'ASX 100 job cuts hit the giants while smaller listed firms keep hiring',
      "Standard Chartered Bank shuts down ex-worker's six discrimination claims",
      'Labcorp announces buyout of ‘select assets’ owned by Mako Medical',
      "Deel launches 'layoffs as a service,' raising questions about who it really protects",
      'Volvo Cars announces no new layoffs despite critical situation, Di reports',
      'IOA Healthcare Furniture moves headquarters to High Point, bringing 354 jobs',
      'Oppenheimer relocating headquarters in $66M investment, retaining 1,001 NYC jobs',
    ]) expect(company(h), h).toBeUndefined()
    expect(isPlausibleCompany('Frankfurt and Munich Airports')).toBe(false)
  })
  it('still reads the real ones', () => {
    expect(company('The Guggenheim Just Cut 14% of Its Staff')).toBe('Guggenheim')
    expect(company('Vevo Is Shutting Down After 17 Years, Leaving Employees Behind')).toBe('Vevo')
    expect(company('Ford offers buyouts to 5,000 workers')).toBe('Ford')
    expect(company('Just Eat is cutting 373 jobs in Switzerland')).toBe('Just Eat')
  })
})

describe('a company saying it will not close, and a person warning about layoffs (2026-12-28)', () => {
  it('are not layoffs', () => {
    for (const h of [
      'SpiceJet won’t shut down, Ajay Singh assures employees; says talks on with multiple investors',
      "SpiceJet won't shut down, Ajay Singh tells staff; open to stepping aside",
      'SpiceJet Has No Plans To Shut Down, Ajay Singh Assures Staff; Announces 100-Aircraft Expansion Plan',
      'SpiceJet has no plans to shut down ops, Ajay Singh tells employees; says in talks with investors',
      'Tim Sweeney’s 2027 AI Layoffs Warning: What It Leaves Out',
      'Tim Sweeney’s 2027 AI Layoffs Warning Lands After Epic’s Own Cuts',
    ]) expect(company(h), h).toBeUndefined()
  })
  it('a real cut is still read', () => {
    expect(company('Disney cuts 700 jobs, will not close parks')).toBe('Disney')
    expect(company('Epic Games lays off 1,000 employees')).toBe('Epic Games')
  })
})
