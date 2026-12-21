import { cronBundle } from '@/lib/cron/bundle'
import { GET as market_size } from '../market-size/route'
import { GET as company_hiring_index } from '../company-hiring-index/route'
import { GET as pay_data } from '../pay-data/route'
import { GET as industry_layoffs } from '../industry-layoffs/route'
import { GET as partner_benefits } from '../partner-benefits/route'

// Jobs run in this order, lightest first, so one slow job at the end cannot hold up the rest. pivot-market has its own cron
// (35 8 * * *, vercel.json) since 2026-12-21: it holds ~2M board rows in memory, and run last here, after three other jobs in the
// same process, it ran out of the function's 4 GB (2026-12-21 08:27, "instance was killed because it ran out of available memory").
export const maxDuration = 800

export const GET = cronBundle({
  'market-size': market_size,
  'pay-data': pay_data,
  'company-hiring-index': company_hiring_index,
  // Under a minute: the WARN sector pass, layoffs by industry, and the tracking regions' job counts.
  'industry-layoffs': industry_layoffs,
  // After industry-layoffs (it reads 'industry-layoffs' and the recruit figure): the partner benefits figure and, monthly, the reports.
  'partner-benefits': partner_benefits,
})
