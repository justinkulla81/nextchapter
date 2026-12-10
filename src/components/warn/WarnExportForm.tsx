'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

// Download WARN notices for a region as CSV or JSON: NextChapter admin (CRM › Layoff notices) and an organization's own admins
// (Admin › Layoff data feed). The file is fetched so the page can show what happened: how many notices, none, or the error.

type Status = { kind: 'done' | 'empty' | 'error'; text: string } | null

export function WarnExportForm(props: {
  /** The export route; the form's fields are sent as its query string. */
  endpoint: string
  defaultStates?: string
  defaultCounties?: string
  /** Shown under the fields: e.g. "Your region: KY (Jefferson, Oldham)". */
  hint?: string
}) {
  const [busy, setBusy] = useState<'csv' | 'json' | null>(null)
  const [status, setStatus] = useState<Status>(null)

  async function download(form: HTMLFormElement, format: 'csv' | 'json') {
    setBusy(format)
    setStatus(null)
    try {
      const params = new URLSearchParams()
      const data = new FormData(form)
      for (const k of ['states', 'counties', 'from', 'to']) {
        const v = String(data.get(k) ?? '').trim()
        if (v) params.set(k, v)
      }
      params.set('format', format)
      const res = await fetch(`${props.endpoint}?${params}`, { credentials: 'same-origin' })
      const type = res.headers.get('Content-Type') ?? ''
      if (!res.ok || (!type.includes('text/csv') && !type.includes('application/json'))) {
        const err = type.includes('application/json') ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null
        setStatus({ kind: 'error', text: err ?? 'The download did not work. Reload the page and try again; if it keeps failing, sign in again.' })
        return
      }
      const rows = Number(res.headers.get('X-Row-Count') ?? '0')
      const truncated = res.headers.get('X-Truncated') === '1'
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `warn-notices.${format}`
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setStatus(
        rows === 0
          ? { kind: 'empty', text: 'No layoff notices match this region and these dates. The file has only the column names. Try a wider date range or the whole state.' }
          : { kind: 'done', text: `Downloaded ${rows.toLocaleString('en-US')} notice${rows === 1 ? '' : 's'}.${truncated ? ' That is the most one file holds; narrow the dates to get the rest.' : ''}` },
      )
    } catch {
      setStatus({ kind: 'error', text: 'The download did not reach the server. Check your connection and try again.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <form className={cn('space-y-4', busy && 'cursor-wait [&_*]:cursor-wait')} onSubmit={(e) => e.preventDefault()}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="warn-export-states">States</Label>
          <Input id="warn-export-states" name="states" defaultValue={props.defaultStates} placeholder="KY, IN" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="warn-export-counties">Counties (optional)</Label>
          <Input id="warn-export-counties" name="counties" defaultValue={props.defaultCounties} placeholder="Jefferson, Oldham, IN:Clark" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="warn-export-from">From</Label>
          <Input id="warn-export-from" name="from" type="date" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="warn-export-to">To</Label>
          <Input id="warn-export-to" name="to" type="date" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {props.hint ? `${props.hint} ` : ''}No dates: the last 90 days. Counties apply to every state listed, or write IN:Clark for one state. Dismissed notices are left out; up to 5,000 rows a file.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!!busy} onClick={(e) => download(e.currentTarget.form!, 'csv')}>
          {busy === 'csv' ? 'Preparing CSV…' : 'Download CSV'}
        </Button>
        <Button type="button" variant="outline" disabled={!!busy} onClick={(e) => download(e.currentTarget.form!, 'json')}>
          {busy === 'json' ? 'Preparing JSON…' : 'Download JSON'}
        </Button>
      </div>
      {status && (
        <p role={status.kind === 'error' ? 'alert' : 'status'} className={cn('text-sm', status.kind === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
          {status.text}
        </p>
      )}
    </form>
  )
}
