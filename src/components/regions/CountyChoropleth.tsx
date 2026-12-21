'use client'

import { useState } from 'react'
import shapes from '@/lib/regions/data/county-shapes.json'

// The region's counties shaded by open white-collar jobs: one sequential blue ramp, light to dark (the dataviz reference ramp), five
// classes of equal width up to the largest county, and a county with none in the lightest neutral. A 2px white edge between counties.
// Hover or focus a county for its name and figures; the table beside the map carries every value, so color is never the only channel.

const RAMP = ['#cce3fd', '#84b9f3', '#519ced', '#2370cd', '#0f4a96'] as const
const NONE = '#f1f3f5'

type Shapes = Record<string, { width: number; height: number; counties: Record<string, { d: string; cx: number; cy: number }> }>

export interface CountyValue {
  fips: string
  name: string
  open: number
  fresh: number
  pay: number | null
}

export function classBreaks(max: number): number[] {
  const step = Math.max(1, Math.ceil(max / RAMP.length))
  return RAMP.map((_, i) => step * (i + 1))
}

export function CountyChoropleth({ region, values }: { region: string; values: CountyValue[] }) {
  const [hover, setHover] = useState<CountyValue | null>(null)
  const map = (shapes as Shapes)[region]
  if (!map) return null
  const byFips = new Map(values.map((v) => [v.fips, v]))
  const max = Math.max(0, ...values.map((v) => v.open))
  const breaks = classBreaks(max)
  const fill = (n: number) => (n <= 0 ? NONE : RAMP[Math.min(RAMP.length - 1, breaks.findIndex((b) => n <= b))])
  const show = (v: CountyValue | null) => setHover(v)
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">Open white-collar jobs by county</figcaption>
      <div className="relative">
        <svg viewBox={`0 0 ${map.width} ${map.height}`} className="h-auto w-full max-w-xl" role="img" aria-label="Map of the region's counties shaded by open white-collar jobs" onMouseLeave={() => setHover(null)}>
          {Object.entries(map.counties).map(([fips, c]) => {
            const v = byFips.get(fips) ?? { fips, name: fips, open: 0, fresh: 0, pay: null }
            return (
              <path
                key={fips}
                d={c.d}
                fill={fill(v.open)}
                stroke={hover?.fips === fips ? '#191919' : '#ffffff'}
                strokeWidth={2}
                strokeLinejoin="round"
                tabIndex={0}
                aria-label={`${v.name}: ${v.open.toLocaleString('en-US')} open, ${v.fresh.toLocaleString('en-US')} new this month`}
                onMouseEnter={() => show(v)}
                onFocus={() => show(v)}
                onBlur={() => setHover(null)}
                className="outline-none"
              />
            )
          })}
        </svg>
        {hover && (
          <div role="status" className="pointer-events-none absolute top-2 left-2 rounded-md border border-border bg-white px-3 py-2 text-xs shadow-sm">
            <p className="font-medium">{hover.name}</p>
            <p className="tabular-nums">{hover.open.toLocaleString('en-US')} open · {hover.fresh.toLocaleString('en-US')} new this month</p>
            {hover.pay ? <p className="tabular-nums">Median stated pay ${Math.round(hover.pay / 1000)}k</p> : null}
          </div>
        )}
      </div>
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="Map key">
        <li className="inline-flex items-center gap-1"><span aria-hidden="true" className="inline-block size-3 rounded-sm border border-border" style={{ background: NONE }} />None</li>
        {breaks.map((b, i) => (
          <li key={b} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="inline-block size-3 rounded-sm" style={{ background: RAMP[i] }} />
            {i === 0 ? 1 : breaks[i - 1] + 1}–{b.toLocaleString('en-US')}
          </li>
        ))}
      </ul>
    </figure>
  )
}
