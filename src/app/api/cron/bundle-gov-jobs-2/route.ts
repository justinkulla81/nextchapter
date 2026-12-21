import { cronBundle } from '@/lib/cron/bundle'
import { GET as gov_taleo_feed } from '../gov-taleo-feed/route'
import { GET as gov_ukg_feed } from '../gov-ukg-feed/route'
import { GET as gov_nyc_feed } from '../gov-nyc-feed/route'
import { GET as gov_keps_feed } from '../gov-keps-feed/route'
import { GET as gov_calcareers_feed } from '../gov-calcareers-feed/route'
import { GET as jobsreport_neogov } from '../jobsreport-neogov/route'
import { GET as regional_employer_feed } from '../regional-employer-feed/route'
import { GET as chamber_prospects } from '../chamber-prospects/route'

// More government job feeds, weekly (the day after bundle-gov-jobs), lightest first: Taleo sites 40 s, UKG 60 s, New York City 70 s,
// Kentucky school districts 70 s, California state 60 s, jobs-report NEOGOV refresh 110 s, then the Louisville region's large
// employers' own job systems, up to 270 s. Last, the chamber prospect list (src/lib/chambers/refresh.ts): ~10 s a week, up to ~8 minutes
// on the monthly IRS read and while the 200 chamber contacts are being found.
export const maxDuration = 800

export const GET = cronBundle({
  'gov-taleo-feed': gov_taleo_feed,
  'gov-ukg-feed': gov_ukg_feed,
  'gov-nyc-feed': gov_nyc_feed,
  'gov-keps-feed': gov_keps_feed,
  'gov-calcareers-feed': gov_calcareers_feed,
  'jobsreport-neogov': jobsreport_neogov,
  'regional-employer-feed': regional_employer_feed,
  'chamber-prospects': chamber_prospects,
})
