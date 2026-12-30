'use client'

// Paste a list or upload a CSV, see who will be invited and why anyone is skipped, then send (owner brief, 2026-12-21). One form
// for colleagues, partner organizations and member companies; the preview uses the same parser the server runs before sending.

import { useEffect, useMemo, useState, useTransition } from 'react'
import posthog from 'posthog-js'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { CopyButton } from '@/components/ui/copy-button'
import { SpinnerCursor } from '@/components/ui/spinner-cursor'
import { cn } from '@/lib/utils'
import { EMPLOYER_POSTER, ORG_PRESETS, PERSON_PRESETS, DEFAULT_ORG_PRESET, DEFAULT_PERSON_PRESET, orgPreset, personPreset } from '@/lib/workforce/access-presets'
import { ecoKindLabel } from '@/lib/workforce/ecosystem'
import { parseAlumniList } from '@/lib/alumni/come-home'
import { MAX_COMPANIES_PER_IMPORT, MAX_PARTNERS_PER_SEND, MAX_ROSTER_PER_SEND, MAX_STAFF_PER_SEND, STATUS_LABEL, countStatuses, parseCompanyList, parsePartnerList, parseRosterList, parseStaffList, type RosterRow, type RowStatus } from '@/lib/workforce/bulk-invite'
import { FileInput } from '@/components/ui/file-input'

// 'roster': a rapid response's laid-off workers from the employer's list (rapid-onboarding.ts). Its preview adds the server's
// checks (unsubscribed, already invited or joined, seats left) through `check`, and Send waits until the list shown was checked.
// 'alumni': a partner college's alumni for its Come home campaign (src/lib/alumni/come-home.ts); the server keeps only those living
// outside the region, through `check`, like a roster.
export type BulkKind = 'staff' | 'partners' | 'companies' | 'roster' | 'alumni'
type Result = { ok?: boolean; error?: string; message?: string; failed?: { label: string; reason: string }[]; links?: { org: string; url: string }[] } | undefined

const EXAMPLE: Record<BulkKind, string> = {
  staff: 'name,email,access\nJordan Lee,jordan.lee@yourorg.org,Colleague (full)\nSam Ortiz,sam.ortiz@yourorg.org,View only',
  partners: 'organization,type,contact name,email\nJefferson County Government,County,Pat Moore,pat.moore@county.gov\nGreater Lexington Chamber,Chamber,,',
  companies: 'name,industry,city,state,contact name,email\nAcme Logistics,Transportation,Louisville,KY,Dana Cruz,dana@acme.com',
  roster: 'name,email,title\nJordan Lee,jordan.lee@example.com,Account manager\nSam Ortiz,sam.ortiz@example.com',
  alumni: 'name,email,grad year,city\nJordan Lee,jordan.lee@example.com,2014,"Chicago, IL"\nSam Ortiz,sam.ortiz@example.com,2019,"Nashville, TN"',
}

const LIMIT: Record<BulkKind, number> = { staff: MAX_STAFF_PER_SEND, partners: MAX_PARTNERS_PER_SEND, companies: MAX_COMPANIES_PER_IMPORT, roster: MAX_ROSTER_PER_SEND, alumni: MAX_ROSTER_PER_SEND }
const PREVIEW_ROWS = 50

interface PreviewRow { line: number; primary: string; secondary: string; access: string; status: RowStatus }

/**
 * mode 'send' (Admin › Staff and the partner pages) sends on the button. mode 'keep' (the program builder's steps) keeps the
 * previewed list for later: `run` stores it with its ready-row count, and it is sent from the to-do list after "Start my program".
 */
export function BulkInviteForm({
  kind,
  slug,
  run,
  check,
  onChecked,
  mode = 'send',
  initialText = '',
  initialOption,
  onKept,
}: {
  kind: BulkKind
  slug: string
  run: (text: string, option: string, rows: number) => Promise<Result>
  /** The server's preview of a roster (kind 'roster'); Send waits for it. */
  check?: (text: string) => Promise<{ rows: RosterRow[]; error?: string }>
  onChecked?: (summary: { rows: number; ok: number; skipped: number }) => void
  mode?: 'send' | 'keep'
  initialText?: string
  initialOption?: string
  onKept?: (rows: number) => void
}) {
  const [text, setText] = useState(initialText)
  const [fileError, setFileError] = useState<string | null>(null)
  const [checked, setChecked] = useState<{ text: string; rows: RosterRow[]; error?: string } | null>(null)
  const [checking, startCheck] = useTransition()
  const [option, setOption] = useState<string>(initialOption || (kind === 'staff' ? DEFAULT_PERSON_PRESET : kind === 'partners' ? DEFAULT_ORG_PRESET : ''))
  const [result, setResult] = useState<Result>(undefined)
  const [pending, start] = useTransition()

  const rows: PreviewRow[] = useMemo(() => {
    if (!text.trim()) return []
    if (kind === 'staff') return parseStaffList(text, personPreset(option)?.key ?? DEFAULT_PERSON_PRESET).map((r) => ({ line: r.line, primary: r.name ?? '—', secondary: r.email, access: personPreset(r.preset)?.label ?? '', status: r.status }))
    if (kind === 'roster' || kind === 'alumni') {
      const list = checked?.text === text ? checked.rows : kind === 'alumni' ? parseAlumniList(text) : parseRosterList(text)
      return list.map((r) => ({ line: r.line, primary: r.name ?? '—', secondary: r.email, access: r.title ?? '', status: r.status }))
    }
    if (kind === 'partners') return parsePartnerList(text, orgPreset(option)?.key ?? DEFAULT_ORG_PRESET).map((r) => ({ line: r.line, primary: r.org || '—', secondary: [r.contactName, r.email].filter(Boolean).join(' · ') || 'No contact: you get a link to send', access: r.preset ? orgPreset(r.preset)!.label : ecoKindLabel(r.kind), status: r.status }))
    return parseCompanyList(text).map((r) => ({ line: r.line, primary: r.name || '—', secondary: [r.industry, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '), access: r.contactEmail ?? '', status: r.status }))
  }, [text, option, kind, checked])
  const { ok, skipped } = countStatuses(rows)
  const over = ok > LIMIT[kind]

  // The roster's server checks, a moment after the list stops changing.
  useEffect(() => {
    if ((kind !== 'roster' && kind !== 'alumni') || !check || !text.trim() || checked?.text === text) return
    const t = setTimeout(() => {
      startCheck(async () => {
        const r = await check(text).catch(() => ({ rows: [] as RosterRow[], error: 'We couldn’t check the list just now. Try again in a minute.' }))
        setChecked({ text, rows: r.rows, error: r.error })
        const c = countStatuses(r.rows)
        onChecked?.({ rows: r.rows.length, ok: c.ok, skipped: c.skipped })
      })
    }, 600)
    return () => clearTimeout(t)
  }, [kind, check, text, checked, onChecked])
  const unchecked = (kind === 'roster' || kind === 'alumni') && !!check && !!text.trim() && checked?.text !== text

  const noun = kind === 'companies' ? (ok === 1 ? 'company' : 'companies') : ok === 1 ? 'invite' : 'invites'
  const keep = mode === 'keep'
  const sendLabel = keep ? `Keep ${ok.toLocaleString()} for later` : kind === 'companies' ? `Import ${ok.toLocaleString()} ${noun}` : `Send ${ok.toLocaleString()} ${noun}`
  const whyDisabled = !rows.length ? 'Paste a list or upload a CSV first.' : unchecked ? (kind === 'alumni' ? 'Checking where each alum lives, and for unsubscribes and people already invited…' : 'Checking the list for unsubscribes, people already invited and seats left…') : ok === 0 ? 'No row can be sent yet: the preview says why for each.' : over ? `Up to ${LIMIT[kind].toLocaleString()} at a time. Split the list.` : null

  async function onFile(file: File | undefined) {
    if (!file) return
    const t = await file.text()
    setText(t)
    setResult(undefined)
    posthog.capture('bulk_invite_file_loaded', { slug, kind, bytes: file.size })
  }

  function send() {
    start(async () => {
      const r = await run(text, option, ok)
      setResult(r)
      if (keep) {
        if (r?.ok) onKept?.(ok)
        return
      }
      // A clean send clears the list; a refusal keeps it so nothing typed is lost.
      if (r?.ok && !r.failed?.length) {
        setText('')
        setChecked(null)
      }
    })
  }

  const presetInfo = kind === 'staff' ? personPreset(option) : kind === 'partners' ? orgPreset(option) : null

  return (
    <div className={cn('space-y-4', (pending || checking) && 'cursor-wait')} aria-busy={pending || checking}>
      <SpinnerCursor active={pending || checking} />
      {kind === 'staff' && (
        <div className="space-y-1.5">
          <Label htmlFor={`bulk-${kind}-preset`}>Access for anyone the list doesn’t give one</Label>
          <select id={`bulk-${kind}-preset`} value={option} onChange={(e) => setOption(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
            {PERSON_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {kind === 'partners' && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium" id={`bulk-${kind}-preset`}>
            Kind of partner, for rows with no type
          </p>
          <div role="group" aria-labelledby={`bulk-${kind}-preset`} className="flex flex-wrap gap-2">
            {ORG_PRESETS.map((p) => (
              <Button key={p.key} type="button" size="sm" variant={option === p.key ? 'secondary' : 'outline'} aria-pressed={option === p.key} onClick={() => setOption(p.key)}>
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      )}
      {presetInfo && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{presetInfo.label}</span> sees {presetInfo.sees.charAt(0).toLowerCase() + presetInfo.sees.slice(1)} {presetInfo.does}
        </p>
      )}
      {kind === 'companies' && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={option === 'invite'} onChange={(e) => setOption(e.target.checked ? 'invite' : '')} />
          <span>
            Invite each company’s contact to post jobs
            <span className="block text-xs text-muted-foreground">{EMPLOYER_POSTER.does} Only new companies with an email in the list are invited, up to {MAX_STAFF_PER_SEND} a time.</span>
          </span>
        </label>
      )}

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Label htmlFor={`bulk-${kind}-text`}>{kind === 'companies' ? 'Paste your member list' : kind === 'roster' ? 'Paste the employer’s list' : kind === 'alumni' ? 'Paste your alumni list' : 'Paste a list'}</Label>
          <label className="cursor-pointer text-sm font-medium text-primary hover:underline">
            Upload a CSV
            <FileInput bare kind="csv" accept=".csv,text/csv,text/plain" className="sr-only" onProblem={setFileError} onFile={(f) => void onFile(f ?? undefined)} />
          </label>
        </div>
        {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
        <textarea
          id={`bulk-${kind}-text`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder={EXAMPLE[kind]}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-brand"
        />
        <p className="text-xs text-muted-foreground">
          {kind === 'alumni'
            ? 'A spreadsheet with a header row: name, email, graduation year and the city they live in (“Chicago, IL”, or a state column). Only alumni living outside the region are kept; no one else is stored.'
            : kind === 'roster'
            ? 'One person per line: a name and an email (a personal one works best), and a job title if you have it. A spreadsheet with a header row works too.'
            : kind === 'staff'
              ? 'One person per line: a name and an email, with access if you like. A spreadsheet with a header row works too.'
              : kind === 'partners' ? 'One organization per line. Type, contact name and email are optional.' : 'A spreadsheet with a name column. Industry, city, state and a contact are optional.'}
        </p>
      </div>

      {rows.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm" role="status">
            <span className="font-medium">{ok.toLocaleString()} ready</span>
            {skipped > 0 && <span className="text-muted-foreground"> · {skipped.toLocaleString()} skipped</span>}
            {unchecked && <span className="text-muted-foreground"> · checking…</span>}
          </p>
          <div className="max-h-72 overflow-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-muted text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{kind === 'staff' || kind === 'roster' || kind === 'alumni' ? 'Name' : kind === 'partners' ? 'Organization' : 'Company'}</th>
                  <th className="px-3 py-2 font-medium">{kind === 'staff' || kind === 'roster' || kind === 'alumni' ? 'Email' : kind === 'partners' ? 'Contact' : 'Industry and place'}</th>
                  <th className="px-3 py-2 font-medium">{kind === 'companies' ? 'Contact email' : kind === 'roster' ? 'Title' : kind === 'alumni' ? 'Lives in · class' : 'Access'}</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PREVIEW_ROWS).map((r) => (
                  <tr key={r.line} className="border-t border-border">
                    <td className="px-3 py-1.5">{r.primary}</td>
                    <td className="px-3 py-1.5 break-all">{r.secondary}</td>
                    <td className="px-3 py-1.5">{r.access}</td>
                    <td className={cn('px-3 py-1.5', r.status === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>{kind === 'companies' && r.status === 'ok' ? 'Will import' : STATUS_LABEL[r.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > PREVIEW_ROWS && <p className="text-xs text-muted-foreground">Showing the first {PREVIEW_ROWS} of {rows.length.toLocaleString()} rows.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={send} disabled={pending || !!whyDisabled} aria-describedby={whyDisabled ? `bulk-${kind}-why` : undefined}>
          {pending ? (keep ? 'Keeping…' : kind === 'companies' ? 'Importing…' : 'Sending…') : rows.length ? sendLabel : keep ? 'Keep this list' : kind === 'companies' ? 'Import companies' : 'Send invites'}
        </Button>
        {keep && !whyDisabled && <p className="text-xs text-muted-foreground">Nothing is sent now. You press Send on your to-do list.</p>}
        {whyDisabled && (
          <p id={`bulk-${kind}-why`} className="text-xs text-muted-foreground">
            {whyDisabled}
          </p>
        )}
      </div>

      {checked?.error && checked.text === text && (
        <p role="alert" className="text-sm text-destructive">
          {checked.error}
        </p>
      )}
      {result?.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}
      {result?.message && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {result.message}
        </p>
      )}
      {!!result?.failed?.length && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {result.failed.map((f) => (
            <li key={f.label}>
              <span className="font-medium text-foreground">{f.label}</span>: {f.reason}
            </li>
          ))}
        </ul>
      )}
      {!!result?.links?.length && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Links to send yourself</p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {result.links.map((l) => (
              <li key={l.url} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="font-medium">{l.org}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{l.url}</span>
                <CopyButton text={l.url} label={`Copy the link for ${l.org}`} onCopy={() => posthog.capture('org_invite_link_copied', { slug, org: l.org })} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
