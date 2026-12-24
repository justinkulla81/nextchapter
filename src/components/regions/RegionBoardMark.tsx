'use client'

import { useEffect } from 'react'
import { markRegionArrival } from './region-arrival'

/** On a region board: remembers in this tab that the visitor is on it, with its filters, so a job they open shows the board's sign-up. Renders nothing. */
export function RegionBoardMark({ region, query, label }: { region: string; query: string; label: string }) {
  useEffect(() => markRegionArrival({ region, query, label }), [region, query, label])
  return null
}
