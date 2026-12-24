'use client'

import { useActionState, useState } from 'react'
import { cn } from '@/lib/utils'
import { SubmitButton } from '@/components/ui/submit-button'
import posthog from 'posthog-js'
import { INTENTS, type Intent } from '@/lib/regions/relocation-intent'
import { NAME_CHOICE_HELP, NAME_CHOICE_LABEL } from '@/lib/workforce/member-anonymity'
import { AUDIENCE_FIELDS, MILITARY, TIES, type Military, type Tie } from '@/lib/workforce/signup-audience'

type State = { error?: string } | null

function Choice({ name, label, help, value, onChange, yes = 'Yes, share' }: { name: string; label: string; help: string; value: boolean; onChange: (v: boolean) => void; yes?: string }) {
  return (
    <fieldset className="space-y-2 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <p className="text-sm text-muted-foreground">{help}</p>
      <input type="hidden" name={name} value={value ? 'yes' : 'no'} />
      <div className="flex gap-2">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={cn('rounded-md border px-4 py-1.5 text-sm', value === v ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}
          >
            {v ? yes : 'No'}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * `comeHome`: they came in through a college's Come home campaign (src/lib/alumni/come-home.ts): may the college count them, and are they thinking of moving back.
 * `nameChoice`: they joined a chamber or EDO through one of its links, so they are anonymous to it unless they tick the box (off by default,
 * src/lib/workforce/member-anonymity.ts); with "moving here" a tick opens a Relocator case.
 */
export function WelcomeForm({ action, collegeName, workforce = false, comeHome, nameChoice }: { action: (prev: State, formData: FormData) => Promise<State>; collegeName: string; workforce?: boolean; comeHome?: { college: string; region: string }; nameChoice?: { org: string; region: string; tiesState?: string | null } }) {
  const [state, formAction] = useActionState(action, null)
  // Defaults per the spec: outcome sharing on, search detail off.
  const [shareOutcome, setShareOutcome] = useState(true)
  const [shareSearchDetail, setShareSearchDetail] = useState(false)
  const [shareDossier, setShareDossier] = useState(false)
  const [takeCalls, setTakeCalls] = useState(false)
  // Off until they say yes: the college sees counts only, and only of alumni who agreed.
  const [countForCollege, setCountForCollege] = useState(false)
  const [intent, setIntent] = useState<Intent | null>(null)
  // Off by default: anonymous unless they ask for help.
  const [shareName, setShareName] = useState(false)
  // Both optional (src/lib/workforce/signup-audience.ts): the state grant's target audiences.
  const [military, setMilitary] = useState<Military | null>(null)
  const [ties, setTies] = useState<Tie[]>([])
  const toggleTie = (t: Tie) => setTies((cur) => (t === 'none' ? (cur.includes('none') ? [] : ['none']) : cur.includes(t) ? cur.filter((x) => x !== t) : [...cur.filter((x) => x !== 'none'), t]))
  const chip = (on: boolean) => cn('rounded-md border px-4 py-1.5 text-sm', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')
  return (
    <form action={formAction} className="space-y-4">
      {nameChoice && (
        <>
          {!comeHome && (
            <fieldset className="space-y-2 rounded-lg border border-border bg-card p-4">
              <legend className="px-1 text-sm font-medium">Thinking about moving to {nameChoice.region}?</legend>
              <input type="hidden" name="relocIntent" value={intent ?? ''} />
              <div className="flex gap-2">
                {INTENTS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={intent === o.value}
                    onClick={() => setIntent(intent === o.value ? null : o.value)}
                    className={cn('rounded-md border px-4 py-1.5 text-sm', intent === o.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}
                  >
                    {o.value === 'no' ? 'Not now' : o.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {nameChoice.tiesState && (
            <fieldset className="space-y-2 rounded-lg border border-border bg-card p-4">
              <legend className="px-1 text-sm font-medium">Do you have ties to {nameChoice.tiesState}? (optional)</legend>
              <p className="text-sm text-muted-foreground">Pick any that fit.</p>
              <input type="hidden" name={AUDIENCE_FIELDS.ties} value={ties.join(',')} />
              <div className="flex flex-wrap gap-2">
                {TIES.map((o) => (
                  <button key={o.value} type="button" aria-pressed={ties.includes(o.value)} onClick={() => toggleTie(o.value)} className={chip(ties.includes(o.value))}>
                    {o.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset className="space-y-2 rounded-lg border border-border bg-card p-4">
            <legend className="px-1 text-sm font-medium">Are you a transitioning service member or a military spouse? (optional)</legend>
            <input type="hidden" name={AUDIENCE_FIELDS.military} value={military ?? ''} />
            <div className="flex flex-wrap gap-2">
              {MILITARY.map((o) => (
                <button key={o.value} type="button" aria-pressed={military === o.value} onClick={() => setMilitary(military === o.value ? null : o.value)} className={chip(military === o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-sm">
            <input type="hidden" name="shareName" value={shareName ? 'yes' : 'no'} />
            <input
              type="checkbox"
              checked={shareName}
              onChange={(e) => {
                setShareName(e.target.checked)
                posthog.capture('member_help_consent_toggled', { on: e.target.checked, source: 'welcome' })
              }}
              className="mt-0.5 size-4"
            />
            <span>
              <span className="font-medium">{NAME_CHOICE_LABEL(nameChoice.org)}</span>
              <span className="block text-muted-foreground">{NAME_CHOICE_HELP(nameChoice.org)}</span>
            </span>
          </label>
        </>
      )}
      {comeHome && (
        <>
          <fieldset className="space-y-2 rounded-lg border border-border bg-card p-4">
            <legend className="px-1 text-sm font-medium">Thinking about moving back to {comeHome.region}?</legend>
            <input type="hidden" name="relocIntent" value={intent ?? ''} />
            <div className="flex gap-2">
              {INTENTS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={intent === o.value}
                  onClick={() => setIntent(intent === o.value ? null : o.value)}
                  className={cn('rounded-md border px-4 py-1.5 text-sm', intent === o.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}
                >
                  {o.value === 'no' ? 'Not now' : o.label}
                </button>
              ))}
            </div>
          </fieldset>
          <Choice
            name="countForCollege"
            label={`Let ${comeHome.college} count you as an alum who came home`}
            help={`Counts only, never your name: ${comeHome.college} sees how many of its alumni signed up, moved and found work here.`}
            value={countForCollege}
            onChange={setCountForCollege}
            yes="Yes, count me"
          />
        </>
      )}
      <Choice
        name="shareOutcome"
        label={workforce ? `Tell ${collegeName} when you land a job, and where` : `Tell ${collegeName} when you land a job`}
        help={
          workforce
            ? `Your new employer, title and city, so ${collegeName} can count how many people stay in the region. Nothing about your search.`
            : 'Your new employer and title, so the college can celebrate it and keep your record current. Nothing about your search.'
        }
        value={shareOutcome}
        onChange={setShareOutcome}
      />
      <Choice
        name="shareSearchDetail"
        label={workforce ? `Let ${collegeName}'s career team see your progress` : 'Let Career Services see your progress'}
        help="Your weekly progress and activity, so a counselor can help. Never your assessments or messages."
        value={shareSearchDetail}
        onChange={setShareSearchDetail}
      />
      {workforce && (
        <Choice
          name="shareDossier"
          label="Let hiring member companies see my Dossier"
          help={`Local companies hiring through ${collegeName} can see your verified profile and ask for an introduction. You say yes or no each time.`}
          value={shareDossier}
          onChange={setShareDossier}
        />
      )}
      {!workforce && (
      <label className="flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-sm">
        <input type="checkbox" name="takeCalls" checked={takeCalls} onChange={(e) => setTakeCalls(e.target.checked)} className="mt-0.5 size-4" />
        <span>
          <span className="font-medium">I&apos;ll take a call from a fellow alum.</span>
          <span className="block text-muted-foreground">Up to two short calls a month. You can stop any time.</span>
        </span>
      </label>
      )}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <SubmitButton size="lg" pendingLabel="Setting you up…">
        See my job market
      </SubmitButton>
    </form>
  )
}
