import type { ReactNode } from 'react'

// A form or button a read-only demo cannot use, shown switched off with one line on what it does and that it works in the
// real account (design principles: never disable a control without saying why and how to turn it on). Server only, no state:
// a disabled fieldset turns off every input and button inside it, so nothing is sent.
export function DemoDisabled({ what, children }: { what: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="max-w-2xl text-xs text-muted-foreground">
        {what} This demo is read-only, so it is switched off here; it works in your real account.
      </p>
      <fieldset disabled aria-disabled="true" className="pointer-events-none opacity-60">
        {children}
      </fieldset>
    </div>
  )
}
