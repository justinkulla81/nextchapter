'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { PreviewShell } from '@/components/candidate/PreviewShell'
import { Squiggle } from '@/components/ui/squiggle'
import { cn } from '@/lib/utils'

// The weekly coach on Home (sample data, a made-up member). One verdict from the member's own numbers, one thing to do, and one short
// list. It replaces Home's minutes box, today's note and this week's plan; the pages behind them (Effort and results, Contacts, Learn) stay.
// Every line here is a template filled with numbers: no AI call and no email text.

interface Flow { label: string; sent: number; got: number; gotLabel: string }
interface Coach {
  key: string; option: string; period?: string; headline: string; why: string; flows: Flow[]
  next: string; button: string
  panel: { title: string; before?: string; text?: string; tip?: string; picks?: { name: string; fact: string }[] }
  done: string; whyDetail: string
}

const COACH: Coach[] = [
  {
    key: 'networking', option: 'Applying a lot, not networking', headline: 'Your messages are working better than your applications.',
    why: 'Three messages got you an interview. Fourteen applications haven’t yet. So this week, start with people.',
    flows: [{ label: 'applications', sent: 14, got: 0, gotLabel: 'interviews' }, { label: 'messages to people', sent: 3, got: 1, gotLabel: 'interview' }],
    next: 'Message Sam Ortiz. You applied to Northlake Media on Monday, and you know Sam there.', button: 'See the note to Sam',
    panel: {
      title: 'A short note to Sam',
      text: 'Hi Sam, I hope you’re well. I applied for the Director of Operations role at Northlake on Monday. Could I ask you two questions about how the operations team works? 15 minutes this week or next would be a big help.\n\nMaya',
      tip: 'It asks for 15 minutes, not a job. That is easier to say yes to.',
    },
    done: 'That’s 4 people this month. We’ll look for Sam’s reply and remind you Tuesday if it’s quiet.',
    whyDetail: 'We compared the applications and messages from your last 28 days with the interviews that followed. Sam is in your contacts at a company you applied to.',
  },
  {
    key: 'few', option: 'Not applying enough', period: 'This week', headline: 'Two more good applications will get you moving.',
    why: 'You sent 2 applications this week and your goal is 4. The ones you do send are strong, so you only need a few more.',
    flows: [{ label: 'applications', sent: 2, got: 1, gotLabel: 'interview' }, { label: 'messages to people', sent: 4, got: 1, gotLabel: 'interview' }],
    next: 'Pick two of these three jobs. Each one fits your background.', button: 'See three jobs',
    panel: {
      title: 'Three jobs that fit you',
      picks: [
        { name: 'Director of Operations, Harbor Health', fact: 'You’ve led a team this size. Posted yesterday.' },
        { name: 'Head of Delivery, Lattice Labs', fact: 'Same industry as your last job. You know one person there.' },
        { name: 'VP Operations, Brightwater Foods', fact: 'One step up from your last title. Posted 2 days ago.' },
      ],
    },
    done: 'Saved to your list. Tomorrow morning is open on your calendar, so that’s a good time to apply.',
    whyDetail: 'We compared this week’s applications with the weekly goal you set.',
  },
  {
    key: 'narrow', option: 'Searching too narrowly', headline: 'Your search is a little too narrow.',
    why: '11 of your last 12 applications were for one job title in one city. The one that wasn’t got you an interview.',
    flows: [{ label: 'for the same title and city', sent: 11, got: 0, gotLabel: 'interviews' }, { label: 'for something different', sent: 1, got: 1, gotLabel: 'interview' }],
    next: 'Add one more direction. Here are three that use what you already do.', button: 'See where else to look',
    panel: {
      title: 'Three ways to widen your search',
      picks: [
        { name: 'A nearby role: Program director', fact: 'Uses your planning, budget and team experience.' },
        { name: 'A new industry: Health care operations', fact: 'Hires for your role, and your vendor experience carries over.' },
        { name: 'Another place: Columbus, or remote', fact: 'You said you’d consider moving. More openings for your role.' },
      ],
    },
    done: 'Added. Your job matches will include it from tomorrow.',
    whyDetail: 'We looked at the titles and locations of your last 12 applications, and at what you told us about moving.',
  },
  {
    key: 'ask', option: 'Networking, but a weak ask', headline: 'You’re reaching out. Now make it easier to say yes.',
    why: 'You sent 6 messages and got 1 reply. Four of them didn’t ask for anything specific, so people may not know how to help.',
    flows: [{ label: 'messages to people', sent: 6, got: 1, gotLabel: 'reply' }, { label: 'with a clear ask', sent: 2, got: 1, gotLabel: 'reply' }],
    next: 'Send your next message with one small, clear ask.', button: 'See a better ask',
    panel: {
      title: 'Make the ask small and specific',
      before: 'Let me know if you hear of anything.',
      text: 'I’m looking at operations roles in health care. Do you know one person at Harbor Health I could talk to for 15 minutes?',
      tip: 'One topic, one company and a time limit.',
    },
    done: 'Good. We’ll show you whether the clearer ask gets more replies.',
    whyDetail: 'We check whether a networking email you sent has a specific request in it. We keep only the yes or no, never the email.',
  },
  {
    key: 'new', option: 'Just starting out', headline: 'Let’s start with people who already know you.',
    why: 'There isn’t enough activity yet to tell you what’s working. A few messages is the quickest way to find out.',
    flows: [{ label: 'applications', sent: 1, got: 0, gotLabel: 'interviews' }, { label: 'messages to people', sent: 0, got: 0, gotLabel: 'interviews' }],
    next: 'Tell three people you’re looking. These three emailed with you most recently.', button: 'See who to tell',
    panel: {
      title: 'Three people to tell first',
      picks: [
        { name: 'Sam Ortiz', fact: 'Worked with you for 3 years. Now at Northlake Media.' },
        { name: 'Priya Nair', fact: 'You had coffee in November.' },
        { name: 'Lee Tran', fact: 'A recruiter who wrote to you last month.' },
      ],
    },
    done: 'Great start. We’ll tell you what’s working once there’s enough to go on.',
    whyDetail: 'We wait for at least five applications or messages before we say what is working.',
  },
]

const LISTS = {
  Today: [['Prepare for Brightwater Foods', 'Interview tomorrow at 10 AM. Three likely questions are ready.'], ['Thank Priya Nair', 'You had coffee yesterday and haven’t written yet.'], ['Finish your Excel course', 'One lesson left. Then add it to your résumé.']],
  'This week': [['Take one fractional work step', 'You joined a marketplace but haven’t applied to a project.'], ['Follow up with Harbor Health', 'You applied 9 days ago.']],
  'Waiting on others': [['Lee Tran, recruiter', 'You replied on Monday. We’ll remind you Friday.'], ['Lattice Labs', 'Applied 4 days ago. Nothing to do yet.']],
} as const
type ListName = keyof typeof LISTS

const link = 'text-sm font-medium text-brand underline underline-offset-4'
const primary = 'inline-flex min-h-12 items-center rounded-full bg-action px-7 py-2.5 text-base font-semibold text-action-foreground hover:brightness-95'

/** Each application or message is one dot; the ones that led somewhere are filled. */
function FlowRow({ f }: { f: Flow }) {
  return (
    <div className="space-y-2">
      <p className="text-base text-ink"><span className="font-display text-3xl font-bold tabular-nums">{f.sent}</span> {f.label}</p>
      <div className="flex min-h-4 flex-wrap gap-1.5" aria-hidden>
        {Array.from({ length: f.sent }, (_, i) => <span key={i} className={cn('size-4 rounded-full border-2 border-brand', i < f.got ? 'bg-brand' : 'bg-white')} />)}
      </div>
      <p className="text-sm text-ink">led to <span className="font-semibold">{f.got} {f.gotLabel}</span></p>
    </div>
  )
}

function CoachCard({ c }: { c: Coach }) {
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const picks = c.panel.picks
  const [copied, setCopied] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(c.panel.text ?? ''); setCopied('Copied. Paste it into your own email.') } catch { setCopied('Copy didn’t work here. Select the text and copy it.') }
  }
  return (
    <section aria-labelledby="coach" className="space-y-6 rounded-2xl border border-paper-edge bg-paper p-5 sm:p-7">
      <div className="space-y-3">
        <p className="text-sm font-semibold text-muted-foreground">{c.period ?? 'Your last 4 weeks'}</p>
        <h2 id="coach" className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink text-balance sm:text-3xl">{c.headline}</h2>
        <p className="max-w-2xl text-base text-ink">{c.why}</p>
      </div>
      <div className="grid gap-6 rounded-xl bg-tint-sky p-5 sm:grid-cols-2">{c.flows.map((f) => <FlowRow key={f.label} f={f} />)}</div>
      {done ? (
        <p role="status" className="flex gap-3 rounded-xl bg-tint-mint p-4 text-base text-ink"><Check className="mt-0.5 size-5 shrink-0 text-tint-mint-ink" aria-hidden /><span><span className="font-semibold">Done.</span> {c.done}</span></p>
      ) : (
        <div className="space-y-4">
          <p className="text-base text-ink"><span className="font-semibold">Do this next:</span> {c.next}</p>
          {open && (
            <div className="space-y-4 rounded-xl border border-border bg-white p-5">
              <h3 className="font-display text-xl font-semibold text-ink">{c.panel.title}</h3>
              {c.panel.before && <p className="text-base text-muted-foreground">Instead of: “{c.panel.before}”</p>}
              {c.panel.text && <p className="text-base whitespace-pre-line text-ink">{c.panel.before ? 'Try: “' : ''}{c.panel.text}{c.panel.before ? '”' : ''}</p>}
              {c.panel.tip && <p className="text-sm text-ink"><span className="font-semibold">Why this works:</span> {c.panel.tip}</p>}
              {picks && (
                <ul className="divide-y divide-border">
                  {picks.map((p) => (
                    <li key={p.name}>
                      <label className="flex cursor-pointer gap-3 py-3">
                        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#1d4e89]" checked={picked.includes(p.name)} onChange={() => setPicked((x) => (x.includes(p.name) ? x.filter((n) => n !== p.name) : [...x, p.name]))} />
                        <span><span className="block text-base font-semibold text-ink">{p.name}</span><span className="block text-sm text-muted-foreground">{p.fact}</span></span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {copied && <p role="status" className="text-sm text-ink">{copied}</p>}
            </div>
          )}
          {open && picks && picked.length === 0 && <p className="text-sm text-muted-foreground">Choose at least one to continue.</p>}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {!open && <button type="button" className={primary} onClick={() => setOpen(true)}>{c.button}</button>}
            {open && picks && <button type="button" disabled={picked.length === 0} className={cn(primary, 'disabled:opacity-50')} onClick={() => setDone(true)}>{picked.length > 0 ? `Add ${picked.length} to my list` : 'Add to my list'}</button>}
            {open && !picks && !copied && <button type="button" className={primary} onClick={copy}>Copy the note</button>}
            {open && !picks && copied && <button type="button" className={primary} onClick={() => setDone(true)}>I sent it</button>}
            <details><summary className={cn(link, 'cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>Why am I seeing this?</summary><p className="mt-2 max-w-md text-sm text-ink">{c.whyDetail}</p></details>
          </div>
        </div>
      )}
    </section>
  )
}

function TodoList() {
  const [tab, setTab] = useState<ListName>('Today')
  const [ticked, setTicked] = useState<string[]>([])
  return (
    <section aria-labelledby="todo" className="space-y-4 rounded-2xl border border-border bg-white p-5 sm:p-7">
      <h2 id="todo" className="font-display text-xl font-semibold text-ink">Your list</h2>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(LISTS) as ListName[]).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cn('min-h-10 rounded-full border px-4 text-sm font-medium', tab === t ? 'border-ink bg-ink text-white' : 'border-border bg-white text-ink hover:bg-muted')}>{t}</button>
        ))}
      </div>
      <ul className="divide-y divide-border">
        {LISTS[tab].map(([title, fact]) => {
          const on = ticked.includes(title)
          return (
            <li key={title}>
              <label className="flex cursor-pointer gap-3 py-3">
                <input type="checkbox" checked={on} onChange={() => setTicked((x) => (on ? x.filter((n) => n !== title) : [...x, title]))} className="mt-1 size-5 shrink-0 accent-[#1d4e89]" />
                <span><span className={cn('block text-base font-semibold text-ink', on && 'line-through opacity-60')}>{title}</span><span className="block text-sm text-muted-foreground">{fact}</span></span>
              </label>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Effort() {
  return (
    <section aria-labelledby="effort" className="space-y-3 rounded-2xl border border-border bg-white p-5 sm:p-7">
      <h2 id="effort" className="font-display text-xl font-semibold text-ink">Your effort this week</h2>
      <p className="text-base text-ink">4 of 5 hours · 1 course · active 5 days in a row</p>
      <div className="h-2 overflow-hidden rounded-full bg-border" role="meter" aria-label="Hours this week" aria-valuemin={0} aria-valuemax={5} aria-valuenow={4}><div className="h-full w-4/5 rounded-full bg-brand" /></div>
      <details>
        <summary className={cn(link, 'inline-block cursor-pointer list-none [&::-webkit-details-marker]:hidden')}>Show what we noticed</summary>
        <ul className="mt-3 space-y-3 text-base text-ink">
          <li><span className="font-semibold">Best time to write:</span> in the last 90 days you’ve had 5 replies to 12 morning messages, and 1 reply to 11 sent after 5 PM.</li>
          <li><span className="font-semibold">Learning:</span> you finish what you start. Two courses done, one nearly there.</li>
          <li><span className="font-semibold">Fractional work:</span> you signed up on December 12 and haven’t applied yet.</li>
          <li><span className="font-semibold">Next week’s goal:</span> 5 and a half hours, because you’ve been close to 5 for two weeks.</li>
        </ul>
      </details>
    </section>
  )
}

function FirstMinute({ onPlan }: { onPlan: () => void }) {
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null)
  return (
    <>
      <header className="space-y-2">
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink text-balance sm:text-4xl">Maya, here’s where your search stands.</h1>
        <Squiggle />
        <p className="pt-2 text-base text-ink">We looked at the last 90 days of your Gmail and calendar for job-search activity. You didn’t have to type a thing.</p>
      </header>
      <section className="space-y-6 rounded-2xl border border-paper-edge bg-paper p-5 sm:p-7">
        <dl className="grid grid-cols-3 gap-3 rounded-xl bg-tint-sky p-5">
          {[['14', 'applications'], ['9', 'conversations'], ['1', 'interview']].map(([n, l]) => <div key={l} className="flex flex-col-reverse"><dt className="text-sm text-ink">{l}</dt><dd className="font-display text-4xl font-bold text-ink">{n}</dd></div>)}
        </dl>
        <ul className="space-y-4 text-base text-ink">
          <li><span className="font-semibold">You owe one thank-you.</span> You had coffee with Priya Nair yesterday and haven’t written yet.</li>
          <li><span className="font-semibold">People are your best route.</span> Your one interview came from a message, not an application.</li>
        </ul>
        <div className="space-y-3 rounded-xl border border-border bg-white p-4">
          <p className="text-base text-ink"><span className="font-semibold">Is this a job interview?</span> Tomorrow at 10 AM, “Call with Dana, Brightwater Foods”</p>
          {answer ? (
            <p role="status" className="text-sm text-ink">{answer === 'yes' ? 'Got it. Your prep will be on today’s list.' : 'Thanks. We’ll leave it out of your plan.'} <button type="button" className={link} onClick={() => setAnswer(null)}>Change</button></p>
          ) : (
            <div className="flex gap-2">{(['yes', 'no'] as const).map((a) => <button key={a} type="button" onClick={() => setAnswer(a)} className="min-h-11 rounded-full border border-ink bg-white px-6 text-sm font-semibold text-ink hover:bg-muted">{a === 'yes' ? 'Yes, it is' : 'No, it isn’t'}</button>)}</div>
          )}
        </div>
        <button type="button" className={primary} onClick={onPlan}>See my plan</button>
      </section>
      <p className="text-sm text-muted-foreground">We only read. We never send email or change your calendar.</p>
    </>
  )
}

function DailyEmail({ c, onOpen }: { c: Coach; onOpen: () => void }) {
  return (
    <article className="mx-auto max-w-xl overflow-hidden rounded-2xl border border-border bg-white">
      <div className="border-b border-border bg-muted p-5 text-sm text-ink"><p><span className="font-semibold">From:</span> NextChapter</p><p><span className="font-semibold">Subject:</span> Tomorrow: your 10 AM interview, and one note to send</p></div>
      <div className="space-y-6 p-5 sm:p-7">
        <h1 className="font-display text-2xl font-semibold text-ink">Good morning, Maya. Here’s today.</h1>
        <ul className="space-y-4">{LISTS.Today.map(([t, f]) => <li key={t}><p className="text-base font-semibold text-ink">{t}</p><p className="text-base text-ink">{f}</p></li>)}</ul>
        <div className="space-y-2 rounded-xl bg-tint-sky p-5"><p className="text-sm font-semibold text-ink">This week’s fix</p><p className="font-display text-xl font-semibold text-ink">{c.headline}</p><p className="text-base text-ink">{c.next}</p></div>
        <button type="button" className={primary} onClick={onOpen}>Open my plan</button>
      </div>
    </article>
  )
}

const SCREENS = [['first', 'Just connected'], ['home', 'Home'], ['email', 'Daily email']] as const
type Screen = (typeof SCREENS)[number][0]

export function HomeCoach() {
  const [screen, setScreen] = useState<Screen>('first')
  const [key, setKey] = useState('networking')
  const c = COACH.find((x) => x.key === key)!
  const go = (s: Screen) => { setScreen(s); window.scrollTo(0, 0) }
  return (
    <PreviewShell place="home" entry="today">
      <div className="space-y-3 rounded-xl border border-dashed border-ink/40 p-4">
        <p className="text-sm text-ink"><span className="font-semibold">Preview.</span> Maya and everything here is made up. This box won’t be on the real page.</p>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Screen">{SCREENS.map(([k, l]) => <button key={k} type="button" aria-pressed={screen === k} onClick={() => go(k)} className={cn('min-h-11 rounded-full border px-4 text-sm font-medium', screen === k ? 'border-ink bg-ink text-white' : 'border-border bg-white text-ink')}>{l}</button>)}</div>
          {screen !== 'first' && (
            <label className="text-sm text-ink">Try another situation
              <select value={key} onChange={(e) => setKey(e.target.value)} className="mt-1 block h-11 w-full rounded-lg border border-border bg-white px-3 text-base text-ink">{COACH.map((x) => <option key={x.key} value={x.key}>{x.option}</option>)}</select>
            </label>
          )}
        </div>
      </div>
      {screen === 'first' && <FirstMinute onPlan={() => go('home')} />}
      {screen === 'home' && (
        <>
          <header className="space-y-2"><h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">Good morning, Maya</h1><Squiggle /></header>
          <CoachCard key={c.key} c={c} />
          <TodoList />
          <Effort />
        </>
      )}
      {screen === 'email' && <DailyEmail c={c} onOpen={() => go('home')} />}
    </PreviewShell>
  )
}
