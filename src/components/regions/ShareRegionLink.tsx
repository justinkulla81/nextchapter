'use client'

import { useState } from 'react'
import posthog from 'posthog-js'
import { shareHeading, shareLinks, shareUrl } from '@/lib/regions/referral-share'
import { useRefTag, useRegionArrival } from './region-arrival'
import { regionBySlug } from '@/lib/regions/regions'

/**
 * "Know someone who'd move back to <place>? Send them this link." The link carries the person's referral tag (when known), and they
 * send it themselves: copy, an email they write, LinkedIn or a text. Never sent for them. "N friends joined" is a count, shown from 1.
 */
export function ShareRegionLink({ region, regionName, tag, jobId, job, friends, placement }: {
  region: string
  regionName: string
  tag: string | null
  jobId?: string
  job?: { title: string; company: string }
  friends?: number | null
  placement: 'profile' | 'job_page' | 'preview'
}) {
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null)
  const url = shareUrl(region, tag, jobId)
  const links = shareLinks(url, regionName, job)
  const track = (channel: 'copy' | 'email' | 'linkedin' | 'text') => posthog.capture('referral_link_copied', { channel, region, placement, hasTag: !!tag, jobId: jobId ?? null })
  async function copy() {
    track('copy')
    try {
      await navigator.clipboard.writeText(url)
      setCopied('ok')
    } catch {
      setCopied('failed')
    }
  }
  const linkCls = 'font-medium text-brand underline underline-offset-4'
  return (
    <section aria-labelledby={`share-${placement}`} className="rounded-xl border border-border bg-white p-5">
      <h2 id={`share-${placement}`} className="text-base font-semibold text-ink">{shareHeading(regionName)}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Send them this link{job ? ' to the job' : ''}.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input readOnly value={url} aria-label="Your share link" onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-off-white px-3 text-sm text-ink" />
        <button type="button" onClick={copy} className="h-10 rounded-full bg-action px-5 text-sm font-semibold text-action-foreground hover:brightness-95">
          Copy link
        </button>
      </div>
      {copied && <p role="status" className="mt-2 text-sm text-muted-foreground">{copied === 'ok' ? 'Copied. Paste it wherever you talk to them.' : 'Your browser did not allow copying. Select the link and copy it.'}</p>}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a href={links.email} onClick={() => track('email')} className={linkCls}>Email it</a>
        <a href={links.linkedin} target="_blank" rel="noopener noreferrer" onClick={() => track('linkedin')} className={linkCls}>Post on LinkedIn</a>
        <a href={links.text} onClick={() => track('text')} className={linkCls}>Text it</a>
      </p>
      {!!friends && friends >= 1 && <p className="mt-3 text-sm font-medium text-ink">{friends === 1 ? '1 friend joined' : `${friends.toLocaleString('en-US')} friends joined`} through your link.</p>}
    </section>
  )
}

/** On a job reached from a region board: the share link for this job, with this browser's tag when it signed up. */
export function RegionJobShare({ jobId, title, company }: { jobId: string; title: string; company: string }) {
  const arrival = useRegionArrival()
  const tag = useRefTag(arrival?.region ?? null)
  const region = regionBySlug(arrival?.region)
  if (!region) return null
  return (
    <div className="mt-6 max-w-2xl">
      <ShareRegionLink region={region.slug} regionName={region.name} tag={tag} jobId={jobId} job={{ title, company }} placement="job_page" />
    </div>
  )
}
