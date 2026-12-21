'use client'

// Setup step "Pick the markets you track" (owner brief, 2026-12-21): search the 387 metros, pick up to eight, save, and see the
// first numbers for each at once. The market tracker reads the same list from ?markets=<cbsa,...>.

import { useMemo, useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'
import { MAX_TRACKED_MARKETS } from '@/lib/workforce/setup-sequence'

export interface MarketNumbers { cbsa: string; name: string; costOfLiving: number; unemployment: number | null; period: string | null }
type SaveResult = { ok?: boolean; error?: string; markets?: MarketNumbers[] } | undefined

export function MarketPicker({ slug, choices, suggested, tracked, trackerUrl, save }: {
  slug: string
  choices: { cbsa: string; name: string }[]
  suggested: string[]
  tracked: MarketNumbers[]
  // The tracker's address without the markets list; the list is added here.
  trackerUrl: string
  save: (cbsas: string[]) => Promise<SaveResult>
}) {
  const [picked, setPicked] = useState<string[]>(tracked.map((t) => t.cbsa))
  const [q, setQ] = useState('')
  const [numbers, setNumbers] = useState<MarketNumbers[]>(tracked)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const nameOf = useMemo(() => new Map(choices.map((c) => [c.cbsa, c.name])), [choices])
  const matches = useMemo(() => {
    const n = q.trim().toLowerCase()
    return n.length < 2 ? [] : choices.filter((c) => c.name.toLowerCase().includes(n) && !picked.includes(c.cbsa)).slice(0, 8)
  }, [q, choices, picked])
  const saved = numbers.length > 0 && numbers.length === picked.length && numbers.every((n) => picked.includes(n.cbsa))
  const full = picked.length >= MAX_TRACKED_MARKETS

  const add = (cbsa: string, how: 'search' | 'suggested') => {
    if (full || picked.includes(cbsa)) return
    setPicked([...picked, cbsa])
    setQ('')
    posthog.capture('tracked_market_added', { slug, cbsa, how })
  }

  function onSave() {
    setError(null)
    start(async () => {
      const r = await save(picked)
      if (r?.error) setError(r.error)
      else if (r?.markets) setNumbers(r.markets)
    })
  }

  const suggestions = suggested.filter((c) => !picked.includes(c) && nameOf.has(c)).slice(0, 4)

  return (
    <div className={cn('space-y-4', pending && 'cursor-wait')} aria-busy={pending}>
      <SpinnerCursor active={pending} />
      {picked.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Markets you picked">
          {picked.map((c) => (
            <li key={c} className="flex items-center gap-1 rounded-full border border-border bg-muted px-3 py-1 text-sm">
              {nameOf.get(c) ?? c}
              <button type="button" aria-label={`Remove ${nameOf.get(c) ?? c}`} className="rounded-full p-0.5 hover:bg-background" onClick={() => setPicked(picked.filter((x) => x !== c))}>
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="market-q">{full ? `That’s ${MAX_TRACKED_MARKETS}, the most you can track` : 'Add a metro'}</Label>
        <Input id="market-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nashville, Dallas, Cincinnati…" disabled={full} className="max-w-md" autoComplete="off" />
        {matches.length > 0 && (
          <ul className="max-w-md divide-y divide-border rounded-lg border border-border bg-card" role="listbox" aria-label="Matching metros">
            {matches.map((m) => (
              <li key={m.cbsa}>
                <button type="button" role="option" aria-selected={false} className="w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => add(m.cbsa, 'search')}>
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {!q && suggestions.length > 0 && !full && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-sm">
            <span className="text-muted-foreground">Nearby:</span>
            {suggestions.map((c) => (
              <Button key={c} type="button" size="sm" variant="outline" onClick={() => add(c, 'suggested')}>
                + {nameOf.get(c)!.split(',')[0].split('-')[0]}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={onSave} disabled={pending || picked.length === 0 || saved} aria-describedby={picked.length === 0 ? 'market-why' : undefined}>
          {pending ? 'Saving…' : saved ? 'Saved' : `Track ${picked.length || ''} market${picked.length === 1 ? '' : 's'}`.replace('  ', ' ')}
        </Button>
        {picked.length === 0 && (
          <p id="market-why" className="text-xs text-muted-foreground">
            Add at least one metro to save.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {numbers.length > 0 && (
        <div className="space-y-2" role="status">
          <table className="w-full max-w-xl text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-4 font-medium">Market</th>
                <th className="py-1 pr-4 font-medium">Cost of living</th>
                <th className="py-1 font-medium">Unemployment</th>
              </tr>
            </thead>
            <tbody>
              {numbers.map((n) => (
                <tr key={n.cbsa} className="border-t border-border">
                  <td className="py-1.5 pr-4 font-medium">{n.name}</td>
                  <td className="py-1.5 pr-4 tabular-nums">
                    {n.costOfLiving.toFixed(1)} <span className="text-xs text-muted-foreground">({n.costOfLiving >= 100 ? `${(n.costOfLiving - 100).toFixed(1)}% above` : `${(100 - n.costOfLiving).toFixed(1)}% below`} the US)</span>
                  </td>
                  <td className="py-1.5 tabular-nums">{n.unemployment == null ? '—' : `${n.unemployment.toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">Cost of living: BEA regional price parities (US = 100). Unemployment: BLS county data, the latest month.</p>
          <a
            href={`${trackerUrl}${numbers.map((n) => n.cbsa).join(',')}`}
            className="inline-block text-sm font-medium text-primary hover:underline"
            onClick={() => posthog.capture('market_tracker_opened', { slug, cbsas: numbers.map((n) => n.cbsa), from: 'setup' })}
          >
            Open the market tracker
          </a>
        </div>
      )}
    </div>
  )
}
