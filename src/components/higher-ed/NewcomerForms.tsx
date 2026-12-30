'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { linkCheckLine, type LinkChecks } from '@/lib/newcomers/link-check'
import { CSV_TEMPLATE, FIELDS, FIELD_LABELS, HOUSING_LABELS, LEVELS, LEVEL_LABELS, SUGGESTED_NOTE, WORK_LABELS, type Field, type Housing, type Kind, type Level, type NewcomerItem, type WorkTrack } from '@/lib/newcomers/core'
import { FileInput } from '@/components/ui/file-input'

export type NewcomerResult = { ok: boolean; message: string; errors?: { row: number; error: string }[] }

export interface NewcomerActions {
  add: (raw: Record<string, unknown>) => Promise<NewcomerResult>
  update: (id: string, raw: Record<string, unknown>) => Promise<NewcomerResult>
  setActive: (id: string, active: boolean) => Promise<NewcomerResult>
  move: (id: string, dir: 'up' | 'down') => Promise<NewcomerResult>
  remove: (id: string) => Promise<NewcomerResult>
  importCsv: (text: string) => Promise<NewcomerResult>
  suggest: () => Promise<NewcomerResult>
  answer: (id: string) => Promise<NewcomerResult>
}

function useRun() {
  const [msg, setMsg] = useState<NewcomerResult | null>(null)
  const [pending, start] = useTransition()
  const run = (fn: () => Promise<NewcomerResult>, after?: (r: NewcomerResult) => void) =>
    start(async () => {
      setMsg(null)
      try {
        const r = await fn()
        setMsg(r)
        after?.(r)
      } catch {
        setMsg({ ok: false, message: 'That did not go through. Reload the page and try again.' })
      }
    })
  return { msg, pending, run, setMsg }
}

function Status({ msg }: { msg: NewcomerResult | null }) {
  if (!msg) return null
  return (
    <div role="status" className={cn('text-sm', msg.ok ? 'text-emerald-800' : 'text-destructive')}>
      <p>{msg.message}</p>
      {msg.errors && msg.errors.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {msg.errors.slice(0, 20).map((e) => (
            <li key={`${e.row}-${e.error}`}>Row {e.row}: {e.error}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

const empty = { kind: 'incentive' as Kind, level: 'city' as Level, title: '', whoQualifies: '', amount: '', url: '', verifiedOn: '', active: false, acceptsApplications: false, workTrack: null as WorkTrack | null, housing: null as Housing | null, fields: [] as Field[] }
type Draft = typeof empty
const draftOf = (i: NewcomerItem): Draft => ({ kind: i.kind, level: i.level, title: i.title, whoQualifies: i.whoQualifies ?? '', amount: i.amount ?? '', url: i.url ?? '', verifiedOn: i.verifiedOn ?? '', active: i.active, acceptsApplications: i.acceptsApplications, workTrack: i.workTrack, housing: i.housing, fields: i.fields })

/** The add and edit form. Input is kept when the save fails. */
function ItemForm({ initial, submitLabel, onSubmit, onCancel, disabled, applyThrough }: { initial: Draft; submitLabel: string; onSubmit: (d: Draft) => Promise<NewcomerResult>; onCancel?: () => void; disabled: boolean; applyThrough: boolean }) {
  const [d, setD] = useState<Draft>(initial)
  const { msg, pending, run } = useRun()
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const id = (k: string) => `${submitLabel.replace(/\W/g, '')}-${k}`
  return (
    <form
      className={cn('space-y-3', pending && 'cursor-wait')}
      onSubmit={(e) => {
        e.preventDefault()
        run(() => onSubmit(d), (r) => r.ok && !onCancel && setD(empty))
      }}
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="What it is">
        {(['incentive', 'link'] as Kind[]).map((k) => (
          <Button key={k} type="button" size="sm" variant={d.kind === k ? 'default' : 'outline'} aria-pressed={d.kind === k} onClick={() => set('kind', k)}>
            {k === 'incentive' ? 'Resource' : 'Newcomer link'}
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={id('title')}>Title</Label>
          <Input id={id('title')} value={d.title} onChange={(e) => set('title', e.target.value)} maxLength={160} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor={id('level')}>Level</Label>
          <select id={id('level')} className="h-9 w-full rounded-md border border-border bg-white px-2 text-sm" value={d.level} onChange={(e) => set('level', e.target.value as Level)}>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {LEVEL_LABELS[l]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor={id('who')}>{d.kind === 'link' ? 'What it offers' : 'Who qualifies'}</Label>
          <Input id={id('who')} value={d.whoQualifies} onChange={(e) => set('whoQualifies', e.target.value)} maxLength={400} placeholder="As the program page says it" />
        </div>
        {d.kind === 'incentive' && (
          <div className="space-y-1">
            <Label htmlFor={id('amount')}>Amount (if any)</Label>
            <Input id={id('amount')} value={d.amount} onChange={(e) => set('amount', e.target.value)} maxLength={240} placeholder="Up to $5,000" />
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor={id('url')}>Link</Label>
          <Input id={id('url')} value={d.url} onChange={(e) => set('url', e.target.value)} maxLength={500} placeholder="https://" inputMode="url" />
        </div>
        <div className="space-y-1">
          <Label htmlFor={id('verified')}>Verified on (optional)</Label>
          <Input id={id('verified')} type="date" value={d.verifiedOn} onChange={(e) => set('verifiedOn', e.target.value)} />
        </div>
      </div>
      {d.kind === 'incentive' && (
        <div className="space-y-2 rounded-md bg-muted/40 p-3">
          <p className="text-sm font-medium">Who it is for (for &ldquo;Am I eligible?&rdquo;; leave as Anyone when the program does not say)</p>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Work">
            <span className="w-16 text-sm">Work:</span>
            {([null, 'remote', 'local_job'] as (WorkTrack | null)[]).map((w) => (
              <Button key={w ?? 'any'} type="button" size="sm" variant={d.workTrack === w ? 'default' : 'outline'} aria-pressed={d.workTrack === w} onClick={() => set('workTrack', w)}>
                {w ? WORK_LABELS[w] : 'Anyone'}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Housing">
            <span className="w-16 text-sm">Housing:</span>
            {([null, 'buy', 'rent'] as (Housing | null)[]).map((h) => (
              <Button key={h ?? 'any'} type="button" size="sm" variant={d.housing === h ? 'default' : 'outline'} aria-pressed={d.housing === h} onClick={() => set('housing', h)}>
                {h ? HOUSING_LABELS[h] : 'Anyone'}
              </Button>
            ))}
          </div>
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <legend className="text-sm">Fields (none checked means any field):</legend>
            {FIELDS.map((f) => (
              <label key={f} className="inline-flex items-center gap-1 text-sm">
                <input type="checkbox" checked={d.fields.includes(f)} onChange={(e) => set('fields', e.target.checked ? [...d.fields, f] : d.fields.filter((x) => x !== f))} />
                {FIELD_LABELS[f]}
              </label>
            ))}
          </fieldset>
          {/* "Apply through <org>" is on hold (src/lib/workforce/held-features.ts); the saved value is kept as it is. */}
          {applyThrough && <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Applications">
            <span className="text-sm">Relocators can apply through your team:</span>
            <Button type="button" size="sm" variant={d.acceptsApplications ? 'default' : 'outline'} aria-pressed={d.acceptsApplications} onClick={() => set('acceptsApplications', true)}>
              Yes
            </Button>
            <Button type="button" size="sm" variant={!d.acceptsApplications ? 'default' : 'outline'} aria-pressed={!d.acceptsApplications} onClick={() => set('acceptsApplications', false)}>
              No
            </Button>
          </div>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="On the welcome page">
        <span className="text-sm">On the welcome page:</span>
        <Button type="button" size="sm" variant={d.active ? 'default' : 'outline'} aria-pressed={d.active} onClick={() => set('active', true)}>
          Show
        </Button>
        <Button type="button" size="sm" variant={!d.active ? 'default' : 'outline'} aria-pressed={!d.active} onClick={() => set('active', false)}>
          Hide
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || disabled} className={cn(pending && 'cursor-wait')}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <Status msg={msg} />
    </form>
  )
}

function ItemRow({ item, first, last, actions, canEdit, orgId, applyThrough, linkLine, linkBroken }: { item: NewcomerItem; first: boolean; last: boolean; actions: NewcomerActions; canEdit: boolean; orgId: string; applyThrough: boolean; linkLine: string | null; linkBroken: boolean }) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const { msg, pending, run } = useRun()
  if (editing) {
    return (
      <li className="p-4">
        <ItemForm
          initial={draftOf(item)}
          submitLabel="Save changes"
          disabled={!canEdit}
          applyThrough={applyThrough}
          onSubmit={(d) => actions.update(item.id, d)}
          onCancel={() => setEditing(false)}
        />
      </li>
    )
  }
  return (
    <li className={cn('space-y-2 p-4', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium">
            {item.title} <span className="text-xs font-normal text-muted-foreground">· {item.kind === 'link' ? 'Newcomer link' : LEVEL_LABELS[item.level]}</span>
          </p>
          {item.suggested && <p className="text-xs font-medium text-amber-800">{SUGGESTED_NOTE}</p>}
          {item.amount && <p className="text-sm">{item.amount}</p>}
          {item.whoQualifies && <p className="text-sm text-muted-foreground">{item.kind === 'link' ? item.whoQualifies : `Who qualifies: ${item.whoQualifies}`}</p>}
          {item.url && (
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-primary underline underline-offset-4">
              {item.url}
            </a>
          )}
          {audienceLine(item) && <p className="text-xs text-muted-foreground">For: {audienceLine(item)}</p>}
          {applyThrough && item.acceptsApplications && <p className="text-xs font-medium text-ink">Takes applications through your team</p>}
          <p className="text-xs text-muted-foreground">{item.verifiedOn ? `Verified ${item.verifiedOn}` : 'Not verified yet'}</p>
          {linkLine && <p className={cn('text-xs', linkBroken ? 'font-medium text-amber-800' : 'text-muted-foreground')}>{linkLine}</p>}
        </div>
        <span className="inline-flex items-center gap-1" role="group" aria-label={`${item.title} on the welcome page`}>
          <Button
            type="button"
            size="sm"
            variant={item.active ? 'default' : 'outline'}
            aria-pressed={item.active}
            disabled={pending || !canEdit}
            onClick={() => !item.active && (posthog.capture('newcomer_publish_clicked', { orgId, itemId: item.id, published: true }), run(() => actions.setActive(item.id, true)))}
          >
            Shown
          </Button>
          <Button
            type="button"
            size="sm"
            variant={!item.active ? 'default' : 'outline'}
            aria-pressed={!item.active}
            disabled={pending || !canEdit}
            onClick={() => item.active && (posthog.capture('newcomer_publish_clicked', { orgId, itemId: item.id, published: false }), run(() => actions.setActive(item.id, false)))}
          >
            Hidden
          </Button>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!canEdit} onClick={() => setEditing(true)}>
          {item.suggested ? 'Check and edit' : 'Edit'}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || !canEdit || first} aria-label={`Move ${item.title} up`} onClick={() => run(() => actions.move(item.id, 'up'))}>
          Move up
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || !canEdit || last} aria-label={`Move ${item.title} down`} onClick={() => run(() => actions.move(item.id, 'down'))}>
          Move down
        </Button>
        {confirming ? (
          <>
            <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => run(() => actions.remove(item.id))}>
              Yes, remove “{item.title}”
            </Button>
            <Button type="button" size="sm" variant="outline" autoFocus onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </>
        ) : (
          <Button type="button" size="sm" variant="ghost" disabled={!canEdit} onClick={() => setConfirming(true)}>
            Remove
          </Button>
        )}
      </div>
      <Status msg={msg} />
    </li>
  )
}

export function NewcomerListEditor({ items, suggestions, canEdit, orgId, actions, applyThrough = false, linkChecks = {} }: {
  items: NewcomerItem[]
  suggestions: number
  canEdit: boolean
  orgId: string
  actions: NewcomerActions
  /** "Apply through <org>" is on hold unless the organization turned it on (src/lib/workforce/held-features.ts). */
  applyThrough?: boolean
  /** The monthly link check, per item id (src/lib/newcomers/link-check.ts). */
  linkChecks?: LinkChecks
}) {
  const [adding, setAdding] = useState(items.length === 0 && suggestions === 0)
  const sug = useRun()
  const csv = useRun()
  const [csvProblem, setCsvProblem] = useState<string | null>(null)
  const shown = items.filter((i) => i.active).length
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {suggestions > 0 && (
          <Button
            type="button"
            disabled={sug.pending || !canEdit}
            className={cn(sug.pending && 'cursor-wait')}
            onClick={() => {
              posthog.capture('newcomer_suggestions_clicked', { orgId, suggestions })
              sug.run(() => actions.suggest())
            }}
          >
            {sug.pending ? 'Adding…' : `Add ${suggestions} ${suggestions === 1 ? 'suggestion' : 'suggestions'} from our data`}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={!canEdit} onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          {adding ? 'Close the form' : 'Add an item'}
        </Button>
        <label className={cn('inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-muted', (!canEdit || csv.pending) && 'pointer-events-none opacity-60', csv.pending && 'cursor-wait')}>
          {csv.pending ? 'Importing…' : 'Import a CSV'}
          <FileInput
            bare
            kind="csv"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={!canEdit || csv.pending}
            onProblem={setCsvProblem}
            onFile={async (f, input) => {
              input.value = ''
              if (!f) return
              posthog.capture('newcomer_csv_chosen', { orgId, bytes: f.size })
              const text = await f.text()
              csv.run(() => actions.importCsv(text))
            }}
          />
        </label>
        <a
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATE)}`}
          download="resources-for-newcomers-template.csv"
          className="text-sm text-primary underline underline-offset-4"
          onClick={() => posthog.capture('newcomer_csv_template_downloaded', { orgId })}
        >
          Download the CSV template
        </a>
      </div>
      {!canEdit && <p className="text-xs text-muted-foreground">Your seat can read this list but not change it. Ask an admin on your team for edit access.</p>}
      <Status msg={sug.msg} />
      {csvProblem && <p role="alert" className="text-sm text-destructive">{csvProblem}</p>}
      <Status msg={csv.msg} />
      {adding && (
        <div className="rounded-lg border border-border bg-card p-4">
          <ItemForm initial={empty} submitLabel="Add to the list" disabled={!canEdit} applyThrough={applyThrough} onSubmit={(d) => actions.add(d)} />
        </div>
      )}
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing on the list yet. {suggestions > 0 ? 'Start with the suggestions from our data, then check each one.' : 'Add an item or import a CSV.'}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {items.length} on the list, {shown} shown on your welcome page.
          </p>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {items.map((i, k) => (
              <ItemRow key={i.id} item={i} first={k === 0} last={k === items.length - 1} actions={actions} canEdit={canEdit} orgId={orgId} applyThrough={applyThrough} linkLine={i.active && i.url ? linkCheckLine(linkChecks[i.id]) : null} linkBroken={linkChecks[i.id]?.v === 'broken'} />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

const audienceLine = (i: NewcomerItem) =>
  [i.workTrack ? WORK_LABELS[i.workTrack] : null, i.housing ? HOUSING_LABELS[i.housing] : null, i.fields.length ? i.fields.map((f) => FIELD_LABELS[f]).join(', ') : null].filter(Boolean).join(' · ') || null

export interface RequestRowData {
  id: string
  name: string
  email: string
  fromName: string | null
  note: string | null
  createdAt: string
  /** 'application' for "Apply through <org>", else an introduction. */
  kind?: string | null
  resourceTitle?: string | null
  /** The mover's "Am I eligible?" answers in one line. */
  answers?: string | null
  remote?: boolean
  due?: { overdue: boolean; text: string } | null
}

export function IntroRequestRow({ r, orgName, actions, canEdit, orgId }: { r: RequestRowData; orgName: string; actions: NewcomerActions; canEdit: boolean; orgId: string }) {
  const { msg, pending, run } = useRun()
  const application = r.kind === 'application'
  const subject = encodeURIComponent(application ? `Your application${r.resourceTitle ? ` for ${r.resourceTitle}` : ''}: ${orgName}` : `Your move${r.fromName ? ` from ${r.fromName}` : ''}: ${orgName}`)
  if (msg?.ok) return <li className="p-4 text-sm text-emerald-800">{r.name}: {msg.message}</li>
  return (
    <li className={cn('space-y-1 p-4', pending && 'cursor-wait')}>
      <p className="font-medium">
        {r.name} <span className="text-sm font-normal text-muted-foreground">· {r.fromName ? `moving from ${r.fromName}` : 'city not given'} · {r.createdAt}</span>
      </p>
      <p className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-muted px-2 py-0.5 font-medium">{application ? `Application${r.resourceTitle ? `: ${r.resourceTitle}` : ''}` : 'Introduction'}</span>
        {r.remote && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">Remote worker: keeps their job</span>}
        {r.due && <span className={cn('font-medium', r.due.overdue ? 'text-destructive' : 'text-muted-foreground')}>{r.due.text}</span>}
      </p>
      {r.answers && <p className="text-sm text-muted-foreground">{r.answers}</p>}
      {r.note && <p className="text-sm">{r.note}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <a
          href={`mailto:${r.email}?subject=${subject}`}
          className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground"
          onClick={() => posthog.capture('newcomer_intro_reply_opened', { orgId, requestId: r.id, kind: application ? 'application' : 'intro', overdue: !!r.due?.overdue })}
        >
          Reply to {r.email}
        </a>
        <Button type="button" size="sm" variant="outline" disabled={pending || !canEdit} onClick={() => run(() => actions.answer(r.id))}>
          {pending ? 'Saving…' : 'Mark answered'}
        </Button>
      </div>
      <Status msg={msg} />
    </li>
  )
}
