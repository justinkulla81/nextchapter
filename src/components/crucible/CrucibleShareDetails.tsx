'use client'

import { US_STATES } from '@/lib/constants/us-states'
import { AVAILABILITY_OPTIONS, gradYearOptions } from '@/lib/crucible/employers/candidate-filters'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export interface CrucibleShareDetailsValue {
  shareWork: boolean
  city: string
  state: string
  gradYear: string
  availability: string
}

export const EMPTY_SHARE_DETAILS: CrucibleShareDetailsValue = { shareWork: false, city: '', state: '', gradYear: '', availability: '' }

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

// Shown once a candidate says yes to sharing their resume: what else
// employers may see, and the details employers filter on. All optional.
export function CrucibleShareDetails({
  value,
  onChange,
}: {
  value: CrucibleShareDetailsValue
  onChange: (next: CrucibleShareDetailsValue) => void
}) {
  const set = (patch: Partial<CrucibleShareDetailsValue>) => onChange({ ...value, ...patch })

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <label className="flex items-start gap-2 text-sm text-muted-foreground">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={value.shareWork}
          onChange={(e) => set({ shareWork: e.target.checked })}
        />
        <span>
          Also show employers my work: my answers, the feedback on them, and my chats with the built-in AI. Employers
          trust a score more when they can see how you got it.
        </span>
      </label>

      <p className="text-xs text-muted-foreground">Optional. Employers use these to find you.</p>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="share-city">City</Label>
          <Input id="share-city" value={value.city} maxLength={80} onChange={(e) => set({ city: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="share-state">State</Label>
          <select id="share-state" className={SELECT_CLASS} value={value.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="">Choose</option>
            {US_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="share-grad">Graduation year</Label>
        <select id="share-grad" className={SELECT_CLASS} value={value.gradYear} onChange={(e) => set({ gradYear: e.target.value })}>
          <option value="">Choose</option>
          {gradYearOptions().map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground" id="share-availability">
          When can you start?
        </p>
        <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="share-availability">
          {AVAILABILITY_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={value.availability === o.value}
              onClick={() => set({ availability: value.availability === o.value ? '' : o.value })}
              className={cn(
                'rounded-md border px-2 py-2 text-sm',
                value.availability === o.value ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground'
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
