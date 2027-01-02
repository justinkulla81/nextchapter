// Large employers whose career sites run on Eightfold (checked 2026-12-19: each answers /api/pcsx/search with the domain below and
// lists US jobs). host is the career site; domain is the tenant the site's own search sends. US counts on that day in comments.
export interface EightfoldBoard { employer: string; host: string; domain: string }

export const EIGHTFOLD_BOARDS: readonly EightfoldBoard[] = [
  { employer: 'Microsoft', host: 'apply.careers.microsoft.com', domain: 'microsoft.com' },
  { employer: 'Lockheed Martin', host: 'lockheedmartin.eightfold.ai', domain: 'lockheedmartin.com' }, // 6,369
  { employer: 'Northrop Grumman', host: 'ngc.eightfold.ai', domain: 'ngc.com' }, // 3,394
  { employer: 'Starbucks', host: 'starbucks.eightfold.ai', domain: 'starbucks.com' }, // 18,728, mostly stores
  { employer: 'Eaton', host: 'eaton.eightfold.ai', domain: 'eaton.com' }, // 1,165
  { employer: 'Applied Materials', host: 'careers.appliedmaterials.com', domain: 'appliedmaterials.com' }, // 1,035
  { employer: 'Qualcomm', host: 'careers.qualcomm.com', domain: 'qualcomm.com' }, // 862
  { employer: 'Haleon', host: 'careers.haleon.com', domain: 'haleon.com' }, // 11 on 2027-01-02; moved from the sitemap feed, whose pages carry no job data
  { employer: 'The Estée Lauder Companies', host: 'careers.elcompanies.com', domain: 'elcompanies.com' }, // 632
  { employer: 'Johns Hopkins University', host: 'jhu.eightfold.ai', domain: 'jhu.edu' }, // 628
  { employer: 'Lam Research', host: 'lamresearch.eightfold.ai', domain: 'lamresearch.com' }, // 565
  { employer: 'DPR Construction', host: 'careers.dpr.com', domain: 'dpr.com' }, // 536
  { employer: 'MTSI', host: 'mtsi-va.eightfold.ai', domain: 'mtsi-va.com' }, // 425
  { employer: 'Arcadis', host: 'arcadis.eightfold.ai', domain: 'arcadis.com' }, // 385
  { employer: 'GlobalFoundries', host: 'careers.gf.com', domain: 'globalfoundries.com' }, // 383
  { employer: 'HP', host: 'apply.hp.com', domain: 'hp.com' }, // 380
  { employer: 'Worley', host: 'jobs.worley.com', domain: 'worley.com' }, // 349
  { employer: 'Boston Scientific', host: 'bostonscientific.eightfold.ai', domain: 'bostonscientific.com' }, // 308
  { employer: 'AstraZeneca', host: 'astrazeneca.eightfold.ai', domain: 'astrazeneca.com' }, // 300
  { employer: 'Ralliant', host: 'ralliant.eightfold.ai', domain: 'ralliant.com' }, // 238
  { employer: 'SLB', host: 'slb.eightfold.ai', domain: 'slb.com' }, // 233
  { employer: 'Fortive', host: 'fortive.eightfold.ai', domain: 'fortive.com' }, // 169
  { employer: 'Autodesk', host: 'jobs.autodesk.com', domain: 'autodesk.com' }, // 167
  { employer: 'UKG', host: 'apply.ukg.com', domain: 'ukg.com' }, // 121
  { employer: 'Infineon Technologies', host: 'jobs.infineon.com', domain: 'infineon.com' }, // 114
  { employer: 'Lumen Technologies', host: 'careers.lumen.com', domain: 'lumen.com' }, // 109
  { employer: 'Ericsson', host: 'jobs.ericsson.com', domain: 'ericsson.com' }, // 71
  { employer: 'Dexcom', host: 'careers.dexcom.com', domain: 'dexcom.com' }, // 64
  { employer: 'Twilio', host: 'jobs.twilio.com', domain: 'twilio.com' }, // 47
  { employer: 'Fluor', host: 'careers.fluor.com', domain: 'fluor.com' },
  { employer: 'CoStar Group', host: 'costar.eightfold.ai', domain: 'costar.com' },
  { employer: 'NetApp', host: 'netapp.eightfold.ai', domain: 'netapp.com' },
  { employer: 'HSBC', host: 'portal.careers.hsbc.com', domain: 'hsbc.com' },
  { employer: 'Liberty Mutual', host: 'searchjobs.libertymutualgroup.com', domain: 'libertymutual.com' },
  { employer: 'Ford Motor Company', host: 'ford.eightfold.ai', domain: 'ford.com' }, // found 2026-12-19 by career-site discovery
  { employer: 'John Deere', host: 'johndeere.eightfold.ai', domain: 'johndeere.com' }, // found 2026-12-19 by career-site discovery
]
