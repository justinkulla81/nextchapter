'use client'

import { useState } from 'react'
import posthog from 'posthog-js'
import { cn } from '@/lib/utils'

// A button on a read-only demo page (Chris's participant pages, the coach view, WIOA intake). Clicking it says plainly that
// nothing happens in a preview, and records which action people try, so the demo shows which parts land.
export function DemoPreviewAction({ label, slug, page, primary = false }: { label: string; slug: string; page: string; primary?: boolean }) {
  const [said, setSaid] = useState(false)
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={() => {
          setSaid(true)
          posthog.capture('demo_preview_action_clicked', { slug, page, action: label })
        }}
        className={cn(
          'inline-flex h-10 items-center justify-center rounded-full px-5 text-sm font-semibold',
          primary ? 'bg-action text-action-foreground hover:brightness-95' : 'border border-border bg-white text-ink hover:bg-muted',
        )}
      >
        {label}
      </button>
      {said && (
        <span role="status" className="text-xs text-muted-foreground">
          Preview only: in a real account this goes ahead. Nothing is sent or saved here.
        </span>
      )}
    </span>
  )
}
