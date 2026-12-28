'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { submitMoverAnswer } from '@/app/i/[slug]/move/[id]/actions'
import { JOB_ANSWERS, MOVED_ANSWERS } from '@/lib/workforce/move-verification'

// Three choices each, as adjacent buttons (design principle 1).
function Choice(p: { label: string; options: readonly { key: string; label: string }[]; value: string | null; onChange: (v: string) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{p.label}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={p.label}>
        {p.options.map((o) => (
          <Button key={o.key} type="button" role="radio" aria-checked={p.value === o.key} variant={p.value === o.key ? 'default' : 'outline'} onClick={() => p.onChange(o.key)}>
            {o.label}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

const field = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm'

export interface MoverInitial { moved: string | null; job: string | null; zip: string; county: string; employer: string; startMonth: string; employerConsent: boolean }

export function MoverAnswerForm(p: { slug: string; id: string; sig: string; org: string; regionName: string; counties: { value: string; label: string }[]; initial: MoverInitial; preview?: boolean }) {
  const [moved, setMoved] = useState(p.initial.moved)
  const [job, setJob] = useState(p.initial.job)
  const [zip, setZip] = useState(p.initial.zip)
  const [county, setCounty] = useState(p.initial.county)
  const [employer, setEmployer] = useState(p.initial.employer)
  const [startMonth, setStartMonth] = useState(p.initial.startMonth)
  const [consent, setConsent] = useState(p.initial.employerConsent)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ addressConfirmed: boolean } | null>(null)
  const [pending, start] = useTransition()
  const hasJob = job === 'region' || job === 'elsewhere'

  const send = () => {
    setError(null)
    if (p.preview) return setDone({ addressConfirmed: moved === 'yes' && !!zip && !!county && county !== 'other' })
    start(async () => {
      const r = await submitMoverAnswer(p.slug, p.id, p.sig, { moved, job, zip, county, employer, startMonth, employerConsent: consent })
      if (r.ok) setDone({ addressConfirmed: r.addressConfirmed })
      else setError(r.error)
    })
  }

  if (done) {
    return (
      <div role="status" className="space-y-2 rounded-lg border border-border p-4">
        <p className="font-medium">Thanks. {p.org} has your answers.</p>
        <p className="text-sm text-muted-foreground">
          {done.addressConfirmed ? 'Your move is confirmed by your new address. ' : moved === 'yes' ? 'Add your new ZIP code and county any time from the same link to confirm the move. ' : ''}
          You can change an answer any time from the same link.
        </p>
        <Button type="button" variant="outline" onClick={() => setDone(null)}>Change my answers</Button>
      </div>
    )
  }

  return (
    <div className={cn('space-y-6', pending && 'cursor-wait')}>
      <Choice label={`Did you move to the ${p.regionName} area?`} options={MOVED_ANSWERS} value={moved} onChange={setMoved} />
      {moved === 'yes' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="mv-zip" className="text-sm font-medium">Your new ZIP code</label>
            <input id="mv-zip" inputMode="numeric" autoComplete="postal-code" maxLength={10} value={zip} onChange={(e) => setZip(e.target.value)} placeholder="40202" className={field} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mv-county" className="text-sm font-medium">County</label>
            <select id="mv-county" value={county} onChange={(e) => setCounty(e.target.value)} className={field}>
              <option value="">Pick your county</option>
              {p.counties.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              <option value="other">Another county</option>
            </select>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">Your ZIP and county confirm the move. Only {p.org}&apos;s staff see them.</p>
        </div>
      )}
      <Choice label="Did you take a job?" options={JOB_ANSWERS} value={job} onChange={setJob} />
      {hasJob && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="mv-employer" className="text-sm font-medium">Employer (optional)</label>
              <input id="mv-employer" maxLength={120} value={employer} onChange={(e) => setEmployer(e.target.value)} className={field} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mv-start" className="text-sm font-medium">Start month</label>
              <input id="mv-start" type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} className={field} />
            </div>
          </div>
          {job === 'region' && employer.trim() && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>{p.org} may confirm this with my employer</span>
            </label>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" size="lg" onClick={send} disabled={pending || (!moved && !job)} aria-busy={pending} className={cn(pending && 'cursor-wait')}>
        {pending ? 'Sending…' : 'Send my answers'}
      </Button>
      {!moved && !job && <p className="text-xs text-muted-foreground">Pick an answer to at least one question to send.</p>}
    </div>
  )
}
