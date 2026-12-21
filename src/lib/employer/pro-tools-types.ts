// Shapes the Hiring Pro pay screen shares between pro-tools-server.ts and its view (MarketView). Types only.

import type { PayVsMarket } from '@/lib/pay/market-pay'

export interface RolePay {
  postingId: string
  title: string
  fn: string | null
  group: string | null
  groupLabel: string | null
  state: string | null
  posted: { low: number | null; high: number | null } | null
  market: { p25: number; p50: number; p75: number; geo: string; sample: number } | null
  verdict: PayVsMarket | null
}

export interface Competitor {
  companyName: string
  open: number
  payMid: number | null
}

export interface RoleGroupMarket {
  fn: string
  group: string
  groupLabel: string | null
  state: string
  competitors: Competitor[]
}

export interface CareersJob {
  id: string
  title: string
  location: string | null
  /** The job's public page, or the employer's own listing for a job its job system brought in. */
  href: string
  external: boolean
}
