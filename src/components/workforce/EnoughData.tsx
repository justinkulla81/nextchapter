import { ENOUGH_DATA_NOTE, FIRST_CHECKINS_LINE } from '@/lib/regions/portal-thresholds'
import { cn } from '@/lib/utils'

// The two quiet states of a figure that needs data (src/lib/regions/portal-thresholds.ts): on a demo, a small note on a figure a
// real organization would not see yet; on a real organization, one plain line in its place.

/** A demo's note: "Shown once there's enough data". */
export function EnoughDataNote({ className }: { className?: string }) {
  return <p className={cn('text-xs italic text-muted-foreground', className)}>{ENOUGH_DATA_NOTE}</p>
}

/** The one line in place of figures from mover check-ins before there are enough. */
export function FirstCheckinsLine({ lead, className }: { lead?: string; className?: string }) {
  return (
    <p role="status" className={cn('rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground', className)}>
      {lead ? `${lead} ` : ''}
      {FIRST_CHECKINS_LINE}
    </p>
  )
}
