'use client'

import { useId, useState } from 'react'
import { monthLabel } from '@/lib/regions/hiring-history'

// A trend line chart for the regional hiring history: months on x, jobs on one y-axis (never two), up to five series in the fixed
// categorical order of the dataviz reference palette (validated adjacent-pair for lines). One series: no legend; two to five: a legend
// plus a name at each line's end. Hover (or keyboard focus on a month) shows a crosshair and every series' value. With a single month
// there is no line yet, so each series is a dot and the note says when the line starts.

export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'] as const

export interface TrendSeries {
  key: string
  label: string
  values: (number | null)[]
}

const W = 640
const H = 240
const M = { top: 16, right: 140, bottom: 28, left: 44 }

function niceMax(v: number): number {
  if (v <= 0) return 10
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

export function HiringTrendChart({ months, series, title, onHover }: { months: string[]; series: TrendSeries[]; title: string; onHover?: (month: string) => void }) {
  const id = useId()
  const [hover, setHover] = useState<number | null>(null)
  const shown = series.slice(0, SERIES_COLORS.length)
  const max = niceMax(Math.max(0, ...shown.flatMap((s) => s.values.filter((v): v is number => v != null))))
  const iw = W - M.left - M.right
  const ih = H - M.top - M.bottom
  const x = (i: number) => M.left + (months.length <= 1 ? iw / 2 : (i / (months.length - 1)) * iw)
  const y = (v: number) => M.top + ih - (v / max) * ih
  const ticks = [0, max / 2, max]
  const fmt = (v: number) => v.toLocaleString('en-US')
  const pathOf = (vals: (number | null)[]) => {
    let d = ''
    let pen = false
    vals.forEach((v, i) => {
      if (v == null) return void (pen = false)
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      pen = true
    })
    return d
  }
  // End labels, nudged apart so two lines that end close together do not collide.
  const ends = shown
    .map((s, si) => {
      let last = -1
      s.values.forEach((v, i) => (v != null ? (last = i) : null))
      return last < 0 ? null : { si, i: last, y: y(s.values[last]!) }
    })
    .filter((e): e is { si: number; i: number; y: number } => !!e)
    .sort((a, b) => a.y - b.y)
  for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14
  const step = months.length > 1 ? iw / (months.length - 1) : iw
  const labelEvery = Math.max(1, Math.ceil(months.length / 6))
  const set = (i: number | null) => {
    setHover(i)
    if (i != null) onHover?.(months[i])
  }

  return (
    <figure className="max-w-3xl space-y-2">
      <figcaption id={`${id}-t`} className="text-sm font-medium">{title}</figcaption>
      {shown.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
          {shown.map((s, i) => (
            <li key={s.key} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-0.5 w-4 rounded" style={{ background: SERIES_COLORS[i] }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-t`} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
              <text x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#666666">{fmt(t)}</text>
            </g>
          ))}
          {months.map((m, i) =>
            i % labelEvery === 0 || i === months.length - 1 ? (
              <text key={m} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill="#666666">{monthLabel(m)}</text>
            ) : null,
          )}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} stroke="#9ca3af" strokeWidth={1} />}
          {shown.map((s, si) => (
            <g key={s.key}>
              <path d={pathOf(s.values)} fill="none" stroke={SERIES_COLORS[si]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, i) =>
                v != null && (months.length === 1 || hover === i || s.values[i - 1] == null && s.values[i + 1] == null) ? (
                  <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={SERIES_COLORS[si]} stroke="#ffffff" strokeWidth={2} />
                ) : null,
              )}
            </g>
          ))}
          {shown.length > 1 && shown.length <= 4 &&
            ends.map((e) => (
              <text key={shown[e.si].key} x={x(e.i) + 8} y={e.y} dy="0.32em" fontSize={11} fill="#191919">
                {shown[e.si].label.length > 20 ? `${shown[e.si].label.slice(0, 19)}…` : shown[e.si].label}
              </text>
            ))}
          {months.map((m, i) => (
            <rect
              key={m}
              x={x(i) - step / 2}
              y={M.top}
              width={step}
              height={ih}
              fill="transparent"
              tabIndex={0}
              aria-label={`${monthLabel(m)}: ${shown.map((s) => `${s.label} ${s.values[i] == null ? 'no figure' : fmt(s.values[i]!)}`).join(', ')}`}
              onMouseEnter={() => set(i)}
              onFocus={() => set(i)}
              onBlur={() => setHover(null)}
            />
          ))}
        </svg>
        {hover != null && (
          <div
            role="status"
            className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-md border border-border bg-white px-3 py-2 text-xs shadow-sm"
            style={{ left: `${Math.min(70, (x(hover) / W) * 100)}%` }}
          >
            <p className="mb-1 font-medium">{monthLabel(months[hover])}</p>
            {shown.map((s, si) => (
              <p key={s.key} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ background: SERIES_COLORS[si] }} />
                  {s.label}
                </span>
                <span className="tabular-nums">{s.values[hover] == null ? '—' : fmt(s.values[hover]!)}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </figure>
  )
}
