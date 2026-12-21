'use client'

import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

/** A monthly jobs report download. The server counts the download (partner_report_downloaded); the click is counted here too. */
export function PartnerReportLink({ href, institutionId, month, primary = false, children }: { href: string; institutionId: string; month: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <a
      href={href}
      download
      onClick={() => posthog.capture('partner_report_clicked', { institutionId, month })}
      className={cn(
        'inline-flex h-8 items-center rounded-md px-3 text-sm font-medium print:hidden',
        primary ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'border border-border hover:bg-muted',
      )}
    >
      {children}
    </a>
  )
}
