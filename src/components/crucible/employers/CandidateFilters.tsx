'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { US_STATES } from '@/lib/constants/us-states'
import { AVAILABILITY_OPTIONS, LEVEL_OPTIONS, type CandidateFilters as Filters } from '@/lib/crucible/employers/candidate-filters'
import { cn } from '@/lib/utils'

const FUNCTION_OPTIONS = [
  { value: 'TECH', label: 'Tech / Engineering' },
  { value: 'MARKETING', label: 'Marketing' },
  { value: 'DATA', label: 'Data / Analytics' },
  { value: 'DESIGN', label: 'Design' },
  { value: 'BUSINESS', label: 'Business / Operations' },
  { value: 'GENERALIST', label: 'Not sure yet' },
]

const TRACK_OPTIONS = [
  { value: 'BUSINESS', label: 'Business' },
  { value: 'MARKETING', label: 'Marketing' },
  { value: 'DATA', label: 'Data' },
  { value: 'DESIGN', label: 'Design' },
  { value: 'CODE', label: 'Code' },
]

const SELECT_CLASS =
  'h-9 rounded-md border border-input bg-white px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

// The URL is the only state, so a shared link shows the same candidates.
export function CandidateFilters({ current, gradYears }: { current: Filters; gradYears: number[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  function setFilter(key: keyof Filters, value: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (value) params.set(key, value)
    else params.delete(key)
    params.delete('page')
    startTransition(() => router.push(`${pathname}?${params.toString()}`))
  }

  const anySet = Object.values(current).some(Boolean)

  return (
    <div className={cn('flex flex-wrap items-end gap-4', pending && 'cursor-wait opacity-70')} aria-busy={pending}>
      <Dropdown label="Wants to work in" value={current.function} options={FUNCTION_OPTIONS} onChange={(v) => setFilter('function', v)} />
      <Dropdown label="Track" value={current.track} options={TRACK_OPTIONS} onChange={(v) => setFilter('track', v)} />
      <Buttons
        label="Level reached"
        value={current.level}
        options={[{ value: '', label: 'Any' }, ...LEVEL_OPTIONS.map((o) => ({ value: o.value, label: o.value === 'HARD' ? 'Hard' : 'Standard+' }))]}
        onChange={(v) => setFilter('level', v)}
      />
      <Dropdown
        label="State"
        value={current.state}
        options={US_STATES.map((s) => ({ value: s.code, label: s.name }))}
        onChange={(v) => setFilter('state', v)}
      />
      <Dropdown
        label="Graduation year"
        value={current.gradYear}
        options={gradYears.map((y) => ({ value: String(y), label: String(y) }))}
        onChange={(v) => setFilter('gradYear', v)}
      />
      <Buttons
        label="Can start"
        value={current.availability}
        options={[{ value: '', label: 'Any' }, ...AVAILABILITY_OPTIONS]}
        onChange={(v) => setFilter('availability', v)}
      />
      {anySet && (
        <button
          type="button"
          className="h-9 text-sm font-medium text-muted-foreground underline underline-offset-4"
          onClick={() => startTransition(() => router.push(pathname))}
        >
          Clear filters
        </button>
      )}
    </div>
  )
}

function Dropdown({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value?: string
  options: { value: string; label: string }[]
  onChange: (v: string) => void
}) {
  const id = `filter-${label.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select id={id} className={SELECT_CLASS} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function Buttons({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value?: string
  options: readonly { value: string; label: string }[]
  onChange: (v: string) => void
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex" role="group" aria-label={label}>
        {options.map((o, i) => {
          const active = (value ?? '') === o.value
          return (
            <button
              key={o.value || 'any'}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.value)}
              className={cn(
                'h-9 border border-border px-3 text-sm',
                i > 0 && '-ml-px',
                i === 0 && 'rounded-l-md',
                i === options.length - 1 && 'rounded-r-md',
                active ? 'bg-foreground text-background' : 'bg-white text-foreground'
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
