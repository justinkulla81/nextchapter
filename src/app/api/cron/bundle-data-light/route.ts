import { cronBundle } from '@/lib/cron/bundle'
import { GET as ceo_speaking } from '../ceo-speaking/route'
import { GET as higher_ed_nightly } from '../higher-ed-nightly/route'
import { GET as blackbaud_sync } from '../blackbaud-sync/route'
import { GET as slate_sync } from '../slate-sync/route'
import { GET as workday_sync } from '../workday-sync/route'
import { GET as encompass_sync } from '../encompass-sync/route'
import { GET as dataverse_sync } from '../dataverse-sync/route'
import { GET as recruit_sync } from '../recruit-sync/route'
import { GET as advance_sync } from '../advance-sync/route'
import { GET as salesforce_sync } from '../salesforce-sync/route'
import { GET as anthology_student_sync } from '../anthology-student-sync/route'
import { GET as peoplesoft_sync } from '../peoplesoft-sync/route'
import { GET as populi_sync } from '../populi-sync/route'
import { GET as hubspot_sync } from '../hubspot-sync/route'
import { GET as canvas_sync } from '../canvas-sync/route'
import { GET as moodle_sync } from '../moodle-sync/route'
import { GET as brightspace_sync } from '../brightspace-sync/route'
import { GET as entra_sync } from '../entra-sync/route'
import { GET as google_groups_sync } from '../google-groups-sync/route'
import { GET as blackboard_sync } from '../blackboard-sync/route'
import { GET as okta_sync } from '../okta-sync/route'
import { GET as hivebrite_sync } from '../hivebrite-sync/route'
import { GET as mailchimp_sync } from '../mailchimp-sync/route'
import { GET as constant_contact_sync } from '../constant-contact-sync/route'
import { GET as emma_sync } from '../emma-sync/route'
import { GET as catalog_seeds } from '../catalog-seeds/route'
import { GET as landed_to_managing } from '../landed-to-managing/route'
import { GET as events_refresh } from '../events-refresh/route'
import { GET as funding_opportunities } from '../funding-opportunities/route'
import { GET as expire_job_postings } from '../expire-job-postings/route'
import { GET as job_soc_fill } from '../job-soc-fill/route'
import { GET as likely_openings } from '../likely-openings/route'
import { GET as ellucian_sync } from '../ellucian-sync/route'
import { GET as region_hiring_snapshot } from '../region-hiring-snapshot/route'

// Jobs run in this order, lightest first, so one slow job at the end cannot hold up the rest.
export const maxDuration = 800

export const GET = cronBundle({
  'ceo-speaking': ceo_speaking,
  'higher-ed-nightly': higher_ed_nightly,
  'blackbaud-sync': blackbaud_sync,
  'slate-sync': slate_sync,
  'workday-sync': workday_sync,
  // Early on purpose: Encompass has maintenance from 03:30 Central, and the bundle starts at 03:00 Central in winter.
  'encompass-sync': encompass_sync,
  'dataverse-sync': dataverse_sync,
  'recruit-sync': recruit_sync,
  'advance-sync': advance_sync,
  'salesforce-sync': salesforce_sync,
  'anthology-student-sync': anthology_student_sync,
  'peoplesoft-sync': peoplesoft_sync,
  'populi-sync': populi_sync,
  'hubspot-sync': hubspot_sync,
  'canvas-sync': canvas_sync,
  'moodle-sync': moodle_sync,
  'brightspace-sync': brightspace_sync,
  'entra-sync': entra_sync,
  'google-groups-sync': google_groups_sync,
  'blackboard-sync': blackboard_sync,
  'okta-sync': okta_sync,
  'hivebrite-sync': hivebrite_sync,
  'mailchimp-sync': mailchimp_sync,
  'constant-contact-sync': constant_contact_sync,
  'emma-sync': emma_sync,
  'catalog-seeds': catalog_seeds,
  'landed-to-managing': landed_to_managing,
  'events-refresh': events_refresh,
  'funding-opportunities': funding_opportunities,
  'expire-job-postings': expire_job_postings,
  // Up to 240 s: places open jobs with no occupation code, after expiry has closed the stale ones.
  'job-soc-fill': job_soc_fill,
  'likely-openings': likely_openings,
  // ~2 MB a run: this month's regional hiring history (src/lib/regions/hiring-history-server.ts).
  'region-hiring-snapshot': region_hiring_snapshot,
  // Last: it reads for up to 150 s on purpose (resumable), so it never holds up the jobs above.
  'ellucian-sync': ellucian_sync,
})
