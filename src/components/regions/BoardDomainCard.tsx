'use client'

import { useActionState } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { CopyButton } from '@/components/ui/copy-button'
import { ActionButton } from '@/components/higher-ed/CommunityForms'
import { ConfirmActionButton } from '@/components/higher-ed/ConfirmActionButton'
import { STATUS_LABEL, dnsRecordFor, type BoardDomain } from '@/lib/regions/board-domain'

type R = { ok?: boolean; message?: string; error?: string } | undefined

/**
 * Admin › Branding: the organization's region board on its own web address. One form (the address), then the one DNS record to add and
 * where it stands. Nothing here touches our hosting; NextChapter connects the address.
 */
export function BoardDomainCard({ institutionId, domain, regionName, boardUrl, credit, canEdit, save, cancel, recheck }: {
  institutionId: string
  domain: BoardDomain | null
  regionName: string
  boardUrl: string
  /** True on the free plan: the board shows "Powered by NextChapter". */
  credit: boolean
  canEdit: boolean
  save: (prev: R, formData: FormData) => Promise<R>
  cancel: () => Promise<R>
  recheck: () => Promise<R>
}) {
  const [state, action] = useActionState(save, undefined)
  const posthog = usePostHog()
  const rec = domain ? dnsRecordFor(domain) : null
  return (
    <section aria-labelledby="board-domain-h" className="space-y-4 rounded-lg border border-border bg-card p-4">
      <div className="space-y-1">
        <h2 id="board-domain-h" className="text-base font-semibold">Your job board on your own address</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          The {regionName} board (<a href={boardUrl} className="underline underline-offset-2">{boardUrl.replace(/^https:\/\//, '')}</a>) at an address on your
          website, such as jobs.yourdomain.com, with your logo and color. {credit ? 'On the free plan the board says “Powered by NextChapter”; the paid plan removes it.' : 'Your plan shows no NextChapter credit.'}
        </p>
      </div>

      {!domain || domain.status === 'requested' ? (
        <form action={action} className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1 space-y-1.5">
            <Label htmlFor="board-host">Address</Label>
            <Input id="board-host" name="host" placeholder="jobs.yourdomain.com" defaultValue={domain?.host ?? ''} disabled={!canEdit} autoComplete="off" spellCheck={false} />
          </div>
          {canEdit ? (
            <SubmitButton pendingLabel="Saving…">{domain ? 'Save address' : 'Use this address'}</SubmitButton>
          ) : (
            <p className="text-xs text-muted-foreground">Only your organization’s administrator can set this.</p>
          )}
          {state?.error && <p role="alert" className="w-full text-sm text-destructive">{state.error}</p>}
          {state?.message && <p role="status" className="w-full text-sm text-muted-foreground">{state.message}</p>}
        </form>
      ) : null}

      {domain && rec && (
        <div className="space-y-3">
          <p className="text-sm">
            <span className="font-medium">{domain.host}</span>: {STATUS_LABEL[domain.status]}
            {domain.checkedAt ? <span className="text-muted-foreground"> · checked {new Date(domain.checkedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span> : null}
          </p>
          {domain.status !== 'verified' && (
            <>
              <p className="text-sm text-muted-foreground">
                {domain.status === 'requested'
                  ? 'NextChapter connects the address within one working day. You can add this record at your DNS provider now:'
                  : 'Add this record at your DNS provider (where your website’s domain is managed). It can take a few hours to show.'}
              </p>
              <table className="w-full max-w-2xl text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr><th className="py-1 pr-4 font-medium">Type</th><th className="py-1 pr-4 font-medium">Name</th><th className="py-1 font-medium">Value</th></tr>
                </thead>
                <tbody className="font-mono">
                  <tr>
                    <td className="py-1 pr-4">{rec.type}</td>
                    <td className="py-1 pr-4">{rec.name}</td>
                    <td className="py-1"><span className="mr-2">{rec.value}</span><CopyButton text={rec.value} label="Copy the record value" onCopy={() => posthog?.capture('board_domain_record_copied', { institutionId, host: domain.host, type: 'CNAME' })} /></td>
                  </tr>
                  {domain.txt && (
                    <tr>
                      <td className="py-1 pr-4">TXT</td>
                      <td className="py-1 pr-4">{domain.txt.name}</td>
                      <td className="py-1 break-all"><span className="mr-2">{domain.txt.value}</span><CopyButton text={domain.txt.value} label="Copy the TXT value" onCopy={() => posthog?.capture('board_domain_record_copied', { institutionId, host: domain.host, type: 'TXT' })} /></td>
                    </tr>
                  )}
                </tbody>
              </table>
            </>
          )}
          {domain.error && domain.status !== 'verified' && <p className="text-sm text-muted-foreground">Last check: {domain.error}</p>}
          <div className="flex flex-wrap gap-2">
            {domain.status === 'verified' ? (
              <a href={`https://${domain.host}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary underline underline-offset-4" onClick={() => posthog?.capture('board_domain_opened', { institutionId, host: domain.host })}>
                Open {domain.host}
              </a>
            ) : domain.status !== 'requested' ? (
              <ActionButton label="Check the DNS record" run={recheck} />
            ) : null}
            {canEdit && domain.status === 'requested' && <ConfirmActionButton label="Remove this address" confirm={`Remove ${domain.host}? The board stays on NextChapter's site.`} confirmLabel="Remove it" variant="outline" run={async () => (await cancel()) ?? {}} />}
          </div>
        </div>
      )}
    </section>
  )
}
