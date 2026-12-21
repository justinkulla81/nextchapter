'use client'

import { useActionState, useMemo, useState } from 'react'
import Link from 'next/link'
import { SubmitButton } from '@/components/ui/submit-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CopyButton } from '@/components/ui/copy-button'
import { Button } from '@/components/ui/button'
import { qrSvg } from '@/lib/qr/qr-svg'
import { JOB_FAMILIES, LANDINGS, landingLabel, type Landing } from '@/lib/campaigns/campaign-links'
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
export function ReportCsvLink({ href, report, institutionId, label = 'Download CSV' }: { href: string; report: string; institutionId: string; label?: string }) {
  return (
    <a
      href={href}
      download
      onClick={() => posthog.capture('report_csv_clicked', { institutionId, report })}
      className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-muted print:hidden"
    >
      {label}
    </a>
  )
}

/** The year's report for funders and the state, as a PDF. The server counts the download (annual_report_downloaded). */
export function AnnualReportLink({ href, institutionId, year }: { href: string; institutionId: string; year: number }) {
  return (
    <a
      href={href}
      download
      onClick={() => posthog.capture('annual_report_clicked', { institutionId, year })}
      className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 print:hidden"
    >
      Download the {year} report (PDF)
    </a>
  )
}

export function AddCampaignLinkForm({ slug, markets, homeCity = null }: { slug: string; markets: { cbsa: string; name: string }[]; homeCity?: string | null }) {
  const [state, action] = useActionState<ReportResult, FormData>(addCampaignLink.bind(null, slug), undefined)
  // Where people land: four choices side by side (src/lib/campaigns/campaign-links.ts). An event asks for its date and place.
  const [lands, setLands] = useState<Landing>('jobs')
  const note = LANDINGS.find((l) => l.key === lands)?.note
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor="cl-label">Link name</Label>
          <Input id="cl-label" name="label" required maxLength={80} placeholder={lands === 'event' ? 'Chicago bourbon night' : 'Dallas LinkedIn ad'} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cl-market">Market it targets</Label>
          <select id="cl-market" name="market" defaultValue="" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="">Any market</option>
            {markets.map((m) => <option key={m.cbsa} value={m.cbsa}>{m.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="cl-family">Job family</Label>
          <select id="cl-family" name="family" defaultValue="" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="">Any field</option>
            {JOB_FAMILIES.map((x) => <option key={x.soc} value={x.soc}>{x.label}</option>)}
          </select>
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Where people land</legend>
        <input type="hidden" name="lands" value={lands} />
        <div className="flex flex-wrap gap-2">
          {LANDINGS.map((l) => (
            <Button key={l.key} type="button" size="sm" variant={lands === l.key ? 'default' : 'outline'} aria-pressed={lands === l.key} onClick={() => setLands(l.key)}>
              {landingLabel(l.key, homeCity)}
            </Button>
          ))}
        </div>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </fieldset>
      {lands === 'event' && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="cl-date">Event date</Label>
            <Input id="cl-date" name="eventDate" type="date" required />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="cl-place">Where it is</Label>
            <Input id="cl-place" name="eventPlace" required maxLength={120} placeholder="Old Forester Distilling Co., Chicago" />
          </div>
        </div>
      )}
      {lands === 'page' && (
        <div className="space-y-1 sm:max-w-md">
          <Label htmlFor="cl-target">Page address</Label>
          <Input id="cl-target" name="target" maxLength={300} placeholder="/demo/louisville-talent" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Adding…">Add campaign link</SubmitButton>
        <Note state={state} />
      </div>
    </form>
  )
}

/** The link's QR code as an SVG file, made in the browser (no outside service). */
export function CampaignQrDownload({ url, linkKey, label }: { url: string; linkKey: string; label: string }) {
  const href = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(url, { size: 512, label: `QR code for ${label}` }))}`, [url, label])
  return (
    <a
      href={href}
      download={`${linkKey}-qr.svg`}
      onClick={() => posthog.capture('campaign_qr_downloaded', { campaignLink: linkKey })}
      className="inline-flex h-8 items-center rounded-md border border-input px-3 text-sm hover:bg-muted"
    >
      QR code
    </a>
  )
}

export function CampaignLinkActions({ slug, linkKey, url, label, eventHref }: { slug: string; linkKey: string; url: string; label: string; eventHref?: string | null }) {
  const [state, action] = useActionState<ReportResult, FormData>(removeCampaignLink.bind(null, slug, linkKey), undefined)
  return (
    <form
      action={action}
      onSubmit={(e) => { if (!window.confirm(`Remove the link “${label}”? It stops counting visits. Past counts stay.`)) e.preventDefault() }}
      className="flex flex-wrap items-center gap-2 print:hidden"
    >
      <CopyButton text={url} label="Copy link" onCopy={() => posthog.capture('campaign_link_copied', { campaignLink: linkKey })} />
      <a href={url} target="_blank" rel="noopener" onClick={() => posthog.capture('campaign_link_test_clicked', { campaignLink: linkKey })} className="inline-flex h-8 items-center rounded-md border border-input px-3 text-sm hover:bg-muted">
        Test it
      </a>
      <CampaignQrDownload url={url} linkKey={linkKey} label={label} />
      {eventHref && <a href={eventHref} target="_blank" rel="noopener" className="text-sm text-primary underline underline-offset-2">Event page</a>}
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
