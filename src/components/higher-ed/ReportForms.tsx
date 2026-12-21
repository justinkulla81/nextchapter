'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { SubmitButton } from '@/components/ui/submit-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CopyButton } from '@/components/ui/copy-button'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { addCampaignLink, removeCampaignLink, saveCampaignSpend, type ReportResult } from '@/app/i/[slug]/(portal)/report-actions'

function Note({ state }: { state: ReportResult }) {
  if (state?.error) return <p role="alert" className="text-sm text-destructive">{state.error}</p>
  if (state?.ok && state.message) return <p role="status" className="text-sm text-muted-foreground">{state.message}</p>
  return null
}

/** One report in the Reports list: a link that says which report was opened. */
export function ReportLink({ href, active, report, institutionId, children }: { href: string; active: boolean; report: string; institutionId: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      onClick={() => posthog.capture('report_opened', { institutionId, report })}
      className={cn('block rounded-md px-3 py-2 text-sm transition-colors', active ? 'bg-muted font-semibold text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground')}
    >
      {children}
    </Link>
  )
}

/** The CSV download, counted on the client too so a click that the browser blocks still shows. */
export function ReportCsvLink({ href, report, institutionId }: { href: string; report: string; institutionId: string }) {
  return (
    <a
      href={href}
      download
      onClick={() => posthog.capture('report_csv_clicked', { institutionId, report })}
      className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-muted print:hidden"
    >
      Download CSV
    </a>
  )
}

export function AddCampaignLinkForm({ slug, markets }: { slug: string; markets: { cbsa: string; name: string }[] }) {
  const [state, action] = useActionState<ReportResult, FormData>(addCampaignLink.bind(null, slug), undefined)
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="cl-label">Link name</Label>
          <Input id="cl-label" name="label" required maxLength={80} placeholder="Dallas LinkedIn ad" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cl-market">Market it targets</Label>
          <select id="cl-market" name="market" defaultValue="" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="">Any market</option>
            {markets.map((m) => <option key={m.cbsa} value={m.cbsa}>{m.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="cl-target">Sends people to (optional)</Label>
          <Input id="cl-target" name="target" maxLength={300} placeholder="/demo/louisville-talent" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Adding…">Add campaign link</SubmitButton>
        <Note state={state} />
      </div>
    </form>
  )
}

export function CampaignLinkActions({ slug, linkKey, url, label }: { slug: string; linkKey: string; url: string; label: string }) {
  const [state, action] = useActionState<ReportResult, FormData>(removeCampaignLink.bind(null, slug, linkKey), undefined)
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!window.confirm(`Remove the link “${label}”? It stops counting visits. Past counts stay.`)) e.preventDefault() }}
      className="flex flex-wrap items-center gap-2 print:hidden"
    >
      <CopyButton text={url} label="Copy link" onCopy={() => posthog.capture('campaign_link_copied', { campaignLink: linkKey })} />
      <SubmitButton variant="ghost" size="sm" pendingLabel="Removing…" aria-label={`Remove ${label}`}>Remove</SubmitButton>
      <Note state={state} />
    </form>
  )
}

export function CampaignSpendForm({ slug, month, monthLabel, links }: { slug: string; month: string; monthLabel: string; links: { key: string; label: string; spend: number | null }[] }) {
  const [state, action] = useActionState<ReportResult, FormData>(saveCampaignSpend.bind(null, slug, month), undefined)
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm text-muted-foreground">Dollars spent on each link in {monthLabel}. Leave a box empty when you don’t track it.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {links.map((l) => (
          <div key={l.key} className="space-y-1">
            <Label htmlFor={`sp-${l.key}`}>{l.label}</Label>
            <Input id={`sp-${l.key}`} name={`spend_${l.key}`} inputMode="decimal" defaultValue={l.spend ?? ''} placeholder="1500" />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Saving…">Save spend</SubmitButton>
        <Note state={state} />
      </div>
    </form>
  )
}
