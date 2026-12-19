'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { posthog } from '@/lib/posthog/client'

// Layoffs come in cohorts: everyone cut in the same filing knows the others (docs/growth-plan-2026-12.md §4.4). A share of the
// page itself, not a registration ask: copy the link, email it, or post it. The link carries utm_source=team_share so arrivals
// from a share are counted (PostHog pageviews by utm_source), and every share fires page_shared.
export function ShareWithTeam({ pageType, label, subject }: { pageType: string; label: string; subject: string }) {
  const pathname = usePathname()
  const [copied, setCopied] = useState(false)
  const link = (medium: string) => `https://launchyournextchapter.com${pathname}?utm_source=team_share&utm_medium=${medium}`
  const fire = (channel: string) => posthog.capture('page_shared', { channel, pageType, path: pathname })

  async function copy() {
    try {
      await navigator.clipboard.writeText(link('copy'))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
    fire('copy')
  }

  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`This has the notices, who is hiring and the benefit steps:\n\n${link('email')}`)}`
  const linkedin = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link('linkedin'))}`
  const btn = 'inline-flex h-9 cursor-pointer items-center rounded-full border border-border bg-white px-4 text-sm font-medium text-ink hover:bg-muted'

  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-4">
      <p className="text-sm font-medium text-ink">{label}</p>
      <button type="button" onClick={copy} className={btn} aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</button>
      <a href={mailto} onClick={() => fire('email')} className={btn}>Email it</a>
      <a href={linkedin} target="_blank" rel="noopener noreferrer" onClick={() => fire('linkedin')} className={btn}>Post on LinkedIn</a>
    </div>
  )
}
