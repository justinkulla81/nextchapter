import type { EmailCounts } from '@/lib/crm/email-counts'

const day = (d: Date | null) => (d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '')

/** "3 newsletters · 1 personal" for a person, with the last of each on hover. Says so when we have never emailed them. */
export function CrmEmailCounts({ counts, className = '' }: { counts: EmailCounts | undefined; className?: string }) {
  const c = counts ?? { newsletters: 0, lastNewsletter: null, personal: 0, lastPersonal: null }
  if (!c.newsletters && !c.personal) return <span className={`text-xs text-muted-foreground ${className}`}>Never emailed</span>
  const title = [c.newsletters ? `Last newsletter ${day(c.lastNewsletter)}` : null, c.personal ? `Last personal email ${day(c.lastPersonal)}` : null].filter(Boolean).join(' · ')
  return (
    <span className={`text-xs text-muted-foreground ${className}`} title={title}>
      {[c.newsletters ? `${c.newsletters} newsletter${c.newsletters === 1 ? '' : 's'}` : null, c.personal ? `${c.personal} personal` : null].filter(Boolean).join(' · ')}
    </span>
  )
}
