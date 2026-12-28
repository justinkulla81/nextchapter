import { cronBundle } from '@/lib/cron/bundle'
import { GET as partner_scores } from '../partner-scores/route'
import { GET as workforce_boards } from '../workforce-boards/route'
import { GET as job_segments } from '../job-segments/route'
import { GET as competitor_board_discovery } from '../competitor-board-discovery/route'
import { GET as newcomer_link_check } from '../newcomer-link-check/route'
import { GET as project_domain_watch } from '../project-domain-watch/route'

// Jobs run in this order, lightest first, so one slow job at the end cannot hold up the rest.
export const maxDuration = 800

export const GET = cronBundle({
  'project-domain-watch': project_domain_watch,
  'partner-scores': partner_scores,
  'workforce-boards': workforce_boards,
  'job-segments': job_segments,
  'newcomer-link-check': newcomer_link_check,
  'competitor-board-discovery': competitor_board_discovery,
})
