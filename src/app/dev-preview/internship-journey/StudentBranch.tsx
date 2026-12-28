'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChoiceButtons } from '@/components/onboarding/ChoiceButtons'
import { posthog } from '@/lib/posthog/client'
import { INTERNSHIP_FIELDS, INTERNSHIP_FIELD_LABEL, INTERNSHIP_TERMS, INTERNSHIP_TERM_LABEL, type InternshipField, type InternshipTerm } from '@/lib/internships/fields'
import { US_STATES } from '@/lib/constants/us-states'

// The student branch of onboarding, prototype with sample data (docs/internship-journey.md). It runs after "Where you are"
// when the answer is Student or new grad and the next answer is "An internship or co-op". Two or three questions a screen,
// "why we ask" first, the match count updating as they answer.

export interface SampleInternship { id: string; title: string; company: string; city: string; state: string; field: InternshipField; term: InternshipTerm; deadline: string; pay: string | null }
export interface SampleRole { id: string; title: string; company: string; city: string; sameEmployer: boolean }

type Step = 'what' | 'school' | 'where' | 'matches' | 'track' | 'convert'
const STEPS: Step[] = ['what', 'school', 'where', 'matches', 'track', 'convert']
const STEP_LABEL: Record<Step, string> = { what: 'What you want', school: 'School', where: 'Where', matches: 'Matches', track: 'Applications', convert: 'After the internship' }

const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-2 text-sm'
const STATUSES = ['Saved', 'Applied', 'Interviewing', 'Offer'] as const

export function StudentBranch({ internships, roles, initialStep = 'what' }: { internships: SampleInternship[]; roles: SampleRole[]; initialStep?: Step }) {
  const [step, setStep] = useState<Step>(initialStep)
  const [want, setWant] = useState<'internship' | 'first_job' | null>('internship')
  const [field, setField] = useState<InternshipField | ''>('finance')
  const [school, setSchool] = useState('University of Louisville')
  const [grad, setGrad] = useState('2028-05')
  const [terms, setTerms] = useState<InternshipTerm[]>(['summer'])
  const [state, setState] = useState('KY')
  const [relocate, setRelocate] = useState<'yes' | 'no' | null>('yes')
  const [status, setStatus] = useState<Record<string, (typeof STATUSES)[number]>>({ [internships[0]?.id ?? '']: 'Applied', [internships[1]?.id ?? '']: 'Saved' })

  useEffect(() => {
    if (step === 'school') posthog.capture('internship_journey_started', { source: 'onboarding', preview: true })
    if (step === 'convert') posthog.capture('intern_to_hire_suggested', { roles: roles.length, sameEmployer: roles.filter((r) => r.sameEmployer).length, preview: true })
  }, [step, roles])

  const matches = useMemo(
    () => internships.filter((i) => (!field || i.field === field) && (terms.length === 0 || terms.includes(i.term)) && (relocate === 'yes' || i.state === state)),
    [internships, field, terms, relocate, state],
  )
  const go = (s: Step) => setStep(s)
  const next = () => go(STEPS[Math.min(STEPS.indexOf(step) + 1, STEPS.length - 1)])

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <ol className="flex flex-wrap gap-2 text-xs" aria-label="Preview steps">
        {STEPS.map((s) => (
          <li key={s}>
            <button type="button" onClick={() => go(s)} className={`rounded-full px-3 py-1 ${s === step ? 'bg-brand/10 font-semibold text-brand' : 'text-muted-foreground hover:bg-muted'}`}>{STEP_LABEL[s]}</button>
          </li>
        ))}
      </ol>

      {step === 'what' && (
        <section className="space-y-4">
          <h1 className="font-display text-3xl">What are you looking for?</h1>
          <p className="text-sm text-muted-foreground">Why we ask: an internship search runs on deadlines and terms, a first-job search on fit and level. We set up the one you pick, and you can switch any time.</p>
          <ChoiceButtons name="want" value={want} onChange={setWant} options={[{ value: 'internship', label: 'An internship or co-op', subtext: 'Summer, fall, spring or a co-op term' }, { value: 'first_job', label: 'A full-time first job', subtext: 'Entry-level roles, the usual student path' }]} responsive columns={2} />
          <button type="button" onClick={next} className="h-11 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground">Continue</button>
        </section>
      )}

      {step === 'school' && (
        <section className="space-y-4">
          <h1 className="font-display text-3xl">Your field and school</h1>
          <p className="text-sm text-muted-foreground">Why we ask: employers list internships by major and by class year. These two pick the ones you can actually get.</p>
          <label className="block space-y-1.5 text-sm"><span className="font-medium">Field or major</span>
            <select value={field} onChange={(e) => setField(e.target.value as InternshipField)} className={selectClass}>
              <option value="">Not sure yet</option>
              {INTERNSHIP_FIELDS.map((f) => <option key={f} value={f}>{INTERNSHIP_FIELD_LABEL[f]}</option>)}
            </select>
          </label>
          <label className="block space-y-1.5 text-sm"><span className="font-medium">School</span>
            <input value={school} onChange={(e) => setSchool(e.target.value)} className={selectClass} />
          </label>
          <label className="block space-y-1.5 text-sm"><span className="font-medium">When you graduate</span>
            <input type="month" value={grad} onChange={(e) => setGrad(e.target.value)} className={selectClass} />
          </label>
          <Payoff n={matches.length} />
          <button type="button" onClick={next} className="h-11 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground">Continue</button>
        </section>
      )}

      {step === 'where' && (
        <section className="space-y-4">
          <h1 className="font-display text-3xl">When and where</h1>
          <p className="text-sm text-muted-foreground">Why we ask: most summer internships close in the fall before. Knowing your terms and places, we put the soonest deadlines first.</p>
          <fieldset className="space-y-1.5 text-sm"><legend className="font-medium">Terms you want (pick any)</legend>
            <div className="flex flex-wrap gap-2">
              {INTERNSHIP_TERMS.map((t) => {
                const on = terms.includes(t)
                return <button key={t} type="button" aria-pressed={on} onClick={() => setTerms(on ? terms.filter((x) => x !== t) : [...terms, t])} className={`rounded-lg border-2 px-3 py-2 font-medium ${on ? 'border-brand bg-brand/5 text-brand' : 'border-border bg-white'}`}>{INTERNSHIP_TERM_LABEL[t]}</button>
              })}
            </div>
          </fieldset>
          <label className="block space-y-1.5 text-sm"><span className="font-medium">Where you live or study</span>
            <select value={state} onChange={(e) => setState(e.target.value)} className={selectClass}>
              {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </label>
          <div className="space-y-1.5 text-sm"><span className="font-medium">Would you move for the right internship?</span>
            <ChoiceButtons name="relocate" value={relocate} onChange={setRelocate} options={[{ value: 'yes', label: 'Yes, anywhere in the US' }, { value: 'no', label: 'No, near me only' }]} columns={2} responsive />
          </div>
          <Payoff n={matches.length} />
          <button type="button" onClick={next} className="h-11 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground">See my internships</button>
        </section>
      )}

      {step === 'matches' && (
        <section className="space-y-4">
          <h1 className="font-display text-3xl">{matches.length} internships for you, soonest deadline first</h1>
          <p className="text-sm text-muted-foreground">Each one is in {field ? INTERNSHIP_FIELD_LABEL[field as InternshipField].toLowerCase() : 'a professional field'}, runs in a term you picked and is {relocate === 'yes' ? 'anywhere in the US' : 'near you'}. Apply with your short profile: school, major, graduation date and résumé.</p>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {matches.slice(0, 5).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">{i.title}</p>
                  <p className="text-sm text-muted-foreground">{i.company} · {i.city}, {i.state}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Apply by {i.deadline} · {INTERNSHIP_TERM_LABEL[i.term]} · {i.pay ?? 'Pay not stated'}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setStatus({ ...status, [i.id]: 'Saved' }); posthog.capture('internship_saved', { jobId: i.id, source: 'onboarding', preview: true }) }} className="h-9 rounded-md border border-border px-3 text-sm font-medium">{status[i.id] ? status[i.id] : 'Save'}</button>
                  <button type="button" onClick={() => { setStatus({ ...status, [i.id]: 'Applied' }); posthog.capture('internship_applied', { jobId: i.id, source: 'onboarding', preview: true }) }} className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Apply</button>
                </div>
              </li>
            ))}
          </ul>
          {matches.length === 0 && <p className="rounded-lg border border-border bg-card p-4 text-sm">No internship matches all of that yet. Add a term or say yes to moving, and more show up.</p>}
        </section>
      )}

      {step === 'track' && (
        <section className="space-y-4">
          <h1 className="font-display text-3xl">Your applications</h1>
          <p className="text-sm text-muted-foreground">Every internship you saved or applied to, with its next date. Move one along when you hear back.</p>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {internships.filter((i) => status[i.id]).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div><p className="font-medium">{i.title}</p><p className="text-xs text-muted-foreground">{i.company} · apply by {i.deadline}</p></div>
                <select aria-label={`Status of ${i.title}`} value={status[i.id]} onChange={(e) => setStatus({ ...status, [i.id]: e.target.value as (typeof STATUSES)[number] })} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                  {STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === 'convert' && (
        <section className="space-y-4">
          <h1 className="font-display text-3xl">Your internship ends in August. Here is what comes next.</h1>
          <p className="text-sm text-muted-foreground">Why these: employers hire interns first, so roles at the company you interned with lead the list, then entry-level roles in your region.</p>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {roles.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div><p className="font-medium">{r.title}</p><p className="text-sm text-muted-foreground">{r.company} · {r.city}</p><p className="mt-1 text-xs text-muted-foreground">{r.sameEmployer ? 'Where you interned: ask your manager to refer you.' : 'Entry-level, in your region.'}</p></div>
                <button type="button" className="h-9 rounded-md border border-border px-3 text-sm font-medium">Save</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function Payoff({ n }: { n: number }) {
  return <p className="rounded-lg bg-brand/5 p-3 text-sm"><span className="font-semibold">{n} internships</span> match so far.</p>
}
