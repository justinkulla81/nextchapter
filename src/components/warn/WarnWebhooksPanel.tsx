'use client'

import { useActionState, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { CopyButton } from '@/components/ui/copy-button'
import { ConfirmActionButton } from '@/components/higher-ed/ConfirmActionButton'
import { cn } from '@/lib/utils'
import type { WebhookActionResult, WebhookFormState } from '@/app/i/[slug]/(portal)/warn-webhook-actions'
import { WEBHOOK_EVENTS, eventsLabel, type WebhookAudience, type WebhookEventKey } from '@/lib/warn/webhook-events'

// Webhooks, one panel for both kinds (src/lib/warn/webhooks.ts):
//   Admin › Layoff data feed: the organization's webhooks: layoff notices in its region, and sign-ups, introduction requests and
//     confirmed moves if picked.
//   Employer view › Applicants: a member employer's own webhook for people from the board who flagged an application.
// Each with its last deliveries; add one (the signing secret is shown once), send a test, turn off or delete. The form says plainly
// what each event sends.

export interface WebhookRow {
  id: string
  url: string
  region: string
  events: WebhookEventKey[]
  active: boolean
  createdAt: string
  deliveries: { id: string; event: string; status: string; attempts: number; lastStatusCode: number | null; lastError: string | null; createdAt: string; nextAttemptAt: string | null; notices: number }[]
}

function whatText(d: WebhookRow['deliveries'][number]): string {
  if (d.event === 'warn.test') return 'Test'
  const e = WEBHOOK_EVENTS.find((x) => x.header === d.event)
  if (!e || e.key === 'layoff') return `${d.notices} notice${d.notices === 1 ? '' : 's'}`
  return `${d.notices} · ${e.label.toLowerCase()}`
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function statusText(d: WebhookRow['deliveries'][number]): string {
  const code = d.lastStatusCode ? ` (${d.lastStatusCode})` : ''
  if (d.status === 'DELIVERED') return `Delivered${code}`
  if (d.status === 'FAILED') return `Failed after ${d.attempts} attempt${d.attempts === 1 ? '' : 's'}${code}`
  if (d.attempts === 0) return 'Waiting to send'
  return `Retrying${d.nextAttemptAt ? ` after ${when(d.nextAttemptAt)}` : ''}${code}`
}

function WebhookCard(props: {
  w: WebhookRow
  canEdit: boolean
  test: (id: string) => Promise<WebhookActionResult>
  setActive: (id: string, active: boolean) => Promise<WebhookActionResult>
  remove: (id: string) => Promise<WebhookActionResult>
}) {
  const { w } = props
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<'test' | 'toggle' | null>(null)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const run = (which: 'test' | 'toggle', fn: () => Promise<WebhookActionResult>) => {
    setBusy(which)
    setMessage(null)
    start(async () => {
      try {
        const r = await fn()
        setMessage({ text: r.message, error: !r.ok })
      } catch {
        setMessage({ text: 'That did not go through. Reload the page and try again.', error: true })
      } finally {
        setBusy(null)
      }
    })
  }
  return (
    <li className={cn('space-y-3 rounded-lg border border-border p-4', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-all font-medium">{w.url}</p>
          <p className="text-sm text-muted-foreground">
            {eventsLabel(w.events)}
            {w.events.includes('layoff') && w.region ? ` (${w.region})` : ''} · added {when(w.createdAt)} · {w.active ? 'On' : 'Off: nothing is sent'}
          </p>
        </div>
        {props.canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={pending} onClick={() => run('test', () => props.test(w.id))}>
              {busy === 'test' ? 'Sending test…' : 'Send test'}
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => run('toggle', () => props.setActive(w.id, !w.active))}>
              {busy === 'toggle' ? 'Saving…' : w.active ? 'Turn off' : 'Turn on'}
            </Button>
          </div>
        )}
      </div>
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={cn('text-sm', message.error ? 'text-destructive' : 'text-muted-foreground')}>
          {message.text}
        </p>
      )}
      <div>
        <p className="mb-1 text-sm font-medium">Recent deliveries</p>
        {w.deliveries.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet. New events are sent within the hour; send a test to check the address now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1 pr-4 font-normal">When</th>
                  <th className="py-1 pr-4 font-normal">What</th>
                  <th className="py-1 pr-4 font-normal">Result</th>
                  <th className="py-1 font-normal">Last error</th>
                </tr>
              </thead>
              <tbody>
                {w.deliveries.map((d) => (
                  <tr key={d.id} className="align-top">
                    <td className="py-1 pr-4 whitespace-nowrap">{when(d.createdAt)}</td>
                    <td className="py-1 pr-4 whitespace-nowrap">{whatText(d)}</td>
                    <td className={cn('py-1 pr-4 whitespace-nowrap', d.status === 'FAILED' && 'text-destructive')}>{statusText(d)}</td>
                    <td className="py-1 text-muted-foreground">{d.status === 'DELIVERED' ? '' : d.lastError ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {props.canEdit && (
        <ConfirmActionButton
          label="Delete webhook"
          confirm="Delete this webhook and its delivery log? Nothing more is sent to this address."
          confirmLabel="Yes, delete it"
          variant="outline"
          run={async () => {
            const r = await props.remove(w.id)
            return r.ok ? { message: r.message } : { error: r.message }
          }}
        />
      )}
    </li>
  )
}

/** What each event sends, in plain words, with its fields. A checkbox per event when the organization picks; a description alone for an employer. */
function EventChoices({ audience, picked }: { audience: WebhookAudience; picked: string[] | undefined }) {
  const events = WEBHOOK_EVENTS.filter((e) => e.audience === audience)
  const choose = events.length > 1
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{choose ? 'What to send' : 'What it sends'}</legend>
      <ul className="space-y-2">
        {events.map((e) => (
          <li key={e.key} className="flex gap-2 text-sm">
            {choose && <input id={`wh-ev-${e.key}`} type="checkbox" name="events" value={e.key} defaultChecked={picked ? picked.includes(e.key) : e.key === 'layoff'} className="mt-1 size-4" />}
            {!choose && <input type="hidden" name="events" value={e.key} />}
            <label htmlFor={choose ? `wh-ev-${e.key}` : undefined} className="space-y-0.5">
              <span className="font-medium">{e.label}.</span> <span className="text-muted-foreground">{e.sends} {e.when}</span>
              <span className="block text-xs text-muted-foreground">Fields: {e.fields.join(', ')}.</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  )
}

export function WarnWebhooksPanel(props: {
  /** org: the organization's webhooks (default); employer: a member company's own. */
  audience?: WebhookAudience
  webhooks: WebhookRow[]
  canEdit: boolean
  defaultStates: string
  defaultCounties: string
  regionHint: string
  max: number
  actions: {
    create: (prev: WebhookFormState, f: FormData) => Promise<WebhookFormState>
    test: (id: string) => Promise<WebhookActionResult>
    setActive: (id: string, active: boolean) => Promise<WebhookActionResult>
    remove: (id: string) => Promise<WebhookActionResult>
  }
}) {
  const [state, formAction] = useActionState(props.actions.create, {})
  const full = props.webhooks.length >= props.max
  const audience = props.audience ?? 'org'
  return (
    <div className="space-y-4">
      {state.created && (
        <div role="status" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-medium">Webhook added for {state.created.url}. Copy the signing secret now: it is not shown again.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-white px-2 py-1">{state.created.secret}</code>
            <CopyButton text={state.created.secret} label="Copy the signing secret" />
          </div>
          <p className="text-muted-foreground">
            Each POST carries X-NextChapter-Signature: sha256= followed by the HMAC-SHA256 (hex) of the X-NextChapter-Timestamp value, a period, and the raw body, keyed with this secret.
          </p>
        </div>
      )}

      {props.webhooks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          {audience === 'employer'
            ? 'No webhooks yet. Add your ATS’s or Zapier’s https address below and each person from the board who flags an application is POSTed to it as JSON.'
            : 'No webhooks yet. Add your system’s https address below and what you pick is POSTed to it as JSON.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {props.webhooks.map((w) => (
            <WebhookCard key={w.id} w={w} canEdit={props.canEdit} test={props.actions.test} setActive={props.actions.setActive} remove={props.actions.remove} />
          ))}
        </ul>
      )}

      {props.canEdit && !full && (
        <form action={formAction} className="space-y-4 rounded-lg border border-border p-4">
          <p className="font-medium">Add a webhook</p>
          <div className="space-y-2">
            <Label htmlFor="warn-webhook-url">Address to POST to</Label>
            <Input id="warn-webhook-url" name="url" type="url" required defaultValue={state.values?.url ?? ''} placeholder={audience === 'employer' ? 'https://hooks.zapier.com/hooks/catch/…' : 'https://example.org/hooks/layoffs'} />
          </div>
          <EventChoices audience={audience} picked={state.values?.events} />
          {audience === 'org' && <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="warn-webhook-states">States</Label>
              <Input id="warn-webhook-states" name="states" defaultValue={state.values?.states ?? props.defaultStates} placeholder="KY, IN" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="warn-webhook-counties">Counties (optional)</Label>
              <Input id="warn-webhook-counties" name="counties" defaultValue={state.values?.counties ?? props.defaultCounties} placeholder="Jefferson, Oldham" />
            </div>
          </div>}
          <p className="text-xs text-muted-foreground">{audience === 'org' ? `${props.regionHint} The states and counties apply to layoff notices. ` : ''}Only public https addresses are accepted. A failed delivery is tried again 4 more times over about 15 hours.</p>
          {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
          <SubmitButton pendingLabel="Adding…" savedLabel="Added">Add webhook</SubmitButton>
        </form>
      )}
      {props.canEdit && full && <p className="text-sm text-muted-foreground">You have {props.max} webhooks, the most you can have. Delete one to add another.</p>}
      {!props.canEdit && <p className="text-sm text-muted-foreground">You have read-only access here. {audience === 'employer' ? 'Your company’s hiring contact' : 'An organization admin'} can add or change webhooks.</p>}
    </div>
  )
}
