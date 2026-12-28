'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { LAYOFF_MIN_CHOICES, MAX_TRACKED_INDUSTRIES } from '@/lib/workforce/industries'

// The controls of Talent Hub › Market › Industry layoffs and the setup sequence's Industries step (screens-hub-industries.tsx).

type Result = { ok?: boolean; error?: string; message?: string; url?: string } | undefined

export interface IndustryChoice { code: string; label: string; reason: string | null }

/**
 * Pick up to six industries, the suggested ones first, and the layoff size that makes a to-do (four sizes: buttons side by side).
 * `save` is the bound server action; it fires tracked_industries_saved on the server.
 */
export function IndustryPicker({ suggested, others, tracked, layoffMin, save, saveLabel = 'Save industries' }: {
  suggested: IndustryChoice[]
  others: IndustryChoice[]
  tracked: string[]
  layoffMin: number
  save: (codes: string[], layoffMin: number) => Promise<Result>
  saveLabel?: string
}) {
  const [picked, setPicked] = useState<string[]>(tracked.length ? tracked : suggested.map((s) => s.code).slice(0, MAX_TRACKED_INDUSTRIES))
  const [min, setMin] = useState(layoffMin)
  const [result, setResult] = useState<Result>()
  const [pending, start] = useTransition()
  const full = picked.length >= MAX_TRACKED_INDUSTRIES
  const toggle = (code: string) => setPicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : p.length >= MAX_TRACKED_INDUSTRIES ? p : [...p, code]))
  const chip = (c: IndustryChoice) => {
    const on = picked.includes(c.code)
    return (
      <li key={c.code}>
        <button
          type="button"
          aria-pressed={on}
          onClick={() => toggle(c.code)}
          disabled={!on && full}
          title={!on && full ? `You can track up to ${MAX_TRACKED_INDUSTRIES}. Remove one to add this.` : undefined}
          className={cn('w-full rounded-lg border px-3 py-2 text-left text-sm', on ? 'border-primary bg-primary/5' : 'border-border bg-background', !on && full && 'opacity-60')}
        >
          <span className="font-medium">{on ? '✓ ' : ''}{c.label}</span>
          {c.reason && <span className="block text-xs text-muted-foreground">{c.reason}</span>}
        </button>
      </li>
    )
  }
  return (
    <div className={cn('space-y-4', pending && 'cursor-wait')}>
      {suggested.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Suggested: your region’s biggest and most concentrated industries</p>
          <ul className="grid gap-2 sm:grid-cols-2">{suggested.map(chip)}</ul>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium">More industries</summary>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">{others.map(chip)}</ul>
      </details>
      {full && <p className="text-xs text-muted-foreground">You are tracking the most there is room for ({MAX_TRACKED_INDUSTRIES}). Remove one to add another.</p>}
      <div className="space-y-2">
        <p className="text-sm font-medium">Make a layoff a to-do when it cuts at least</p>
        <div role="group" aria-label="Layoff size" className="flex flex-wrap gap-2">
          {LAYOFF_MIN_CHOICES.map((n) => (
            <Button key={n} type="button" size="sm" variant={min === n ? 'default' : 'outline'} aria-pressed={min === n} onClick={() => setMin(n)}>
              {n} workers
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={pending || !picked.length}
          onClick={() => start(async () => setResult(await save(picked, min)))}
        >
          {pending ? 'Saving…' : saveLabel}
        </Button>
        {!picked.length && <span className="text-sm text-muted-foreground">Pick at least one industry to save.</span>}
      </div>
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result?.message && <p role="status" className="text-sm text-muted-foreground">{result.message}</p>}
    </div>
  )
}

/** A layoff's kit, collapsed until opened; opening it fires industry_layoff_opened once. */
export function LayoffKit({ eventId, industry, city, open, summary, children }: { eventId: string; industry: string; city: string | null; open?: boolean; summary: ReactNode; children: ReactNode }) {
  const [seen, setSeen] = useState(!!open)
  return (
    <details
      open={open}
      className="rounded-lg border border-border bg-card p-4"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && !seen) {
          setSeen(true)
          posthog.capture('industry_layoff_opened', { eventId, industry, city })
        }
      }}
    >
      <summary className="cursor-pointer text-sm">{summary}</summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  )
}

/** A block of drafted text with a Copy button that records the copy. */
export function CopyBlock({ title, text, event, properties }: { title: string; text: string; event: 'industry_board_note_copied' | 'industry_post_copied' | 'industry_targeting_copied'; properties: Record<string, unknown> }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{title}</p>
        <CopyButton text={text} label={`Copy: ${title}`} onCopy={() => posthog.capture(event, properties)} />
      </div>
      <pre className="whitespace-pre-wrap rounded-md bg-muted p-3 text-xs leading-relaxed">{text}</pre>
    </div>
  )
}

/** One click: the campaign link for this layoff's landing page. */
export function CreateKitLinkButton({ create, existingUrl }: { create: () => Promise<Result>; existingUrl: string | null }) {
  const [result, setResult] = useState<Result>()
  const [pending, start] = useTransition()
  const url = result?.url ?? existingUrl
  return (
    <div className={cn('space-y-1', pending && 'cursor-wait')}>
      {url ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Campaign link:</span>
          <a href={url} className="break-all text-primary underline-offset-2 hover:underline">{url}</a>
          <CopyButton text={url} label="Copy the campaign link" />
        </p>
      ) : (
        <Button type="button" disabled={pending} onClick={() => start(async () => setResult(await create()))}>
          {pending ? 'Creating…' : 'Create the campaign link'}
        </Button>
      )}
      {result?.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result?.message && <p role="status" className="text-sm text-muted-foreground">{result.message}</p>}
    </div>
  )
}

export function MarkDoneButton({ run }: { run: () => Promise<Result> }) {
  const [result, setResult] = useState<Result>()
  const [pending, start] = useTransition()
  if (result?.ok) return <p role="status" className="text-sm text-muted-foreground">Marked done. It leaves the list on the next load.</p>
  return (
    <span className={cn(pending && 'cursor-wait')}>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => start(async () => setResult(await run()))}>
        {pending ? 'Saving…' : 'Mark done'}
      </Button>
      {result?.error && <span role="alert" className="ml-2 text-sm text-destructive">{result.error}</span>}
    </span>
  )
}
