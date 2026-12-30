import Image from 'next/image'
import Link from 'next/link'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { HomeHero } from '@/components/home/HomeHero'
import { HomePillars } from '@/components/home/HomePillars'
import { SiteNav } from '@/components/marketing/PublicSiteChrome'
import { SiteFooterColumns } from '@/components/marketing/SiteFooterColumns'
import { Disclosure } from '@/components/organizations/AudienceShell'
import { START_LABEL } from '@/lib/onboarding/start-label'

// The 2027 refresh, for the owner's approval before any live page changes. One look for candidate and organization pages, taken from
// the home page the owner approved on 2026-12-30: the site header, one serif headline, a picture of the product beside it, one orange
// button, plain sections, a navy closing band that repeats the same button, and one footer. Buttons go nowhere here.

const PILL = 'inline-flex min-h-14 items-center justify-center rounded-full bg-action px-8 py-3 text-center text-base font-semibold text-action-foreground hover:brightness-95'
const TEXT_LINK = 'inline-flex min-h-11 items-center text-base font-semibold text-brand underline underline-offset-4'
const H2 = 'font-display text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl'
const H3 = 'text-lg font-semibold text-ink'
const FIELD = 'mt-1 h-12 w-full rounded-lg border border-input bg-white px-3 text-base text-ink'

/** `org`: an organization page drops the header's candidate button, so its own button is the only one. The live header gets these as settings. */
function Page({ org, children }: { org?: boolean; children: ReactNode }) {
  return (
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      <header className={org ? '[&_[data-slot=button]]:hidden' : '[&_[data-slot=button]]:rounded-full'}>
        <SiteNav quietCta />
      </header>
      <main>{children}</main>
      <footer className="bg-ink pt-12 text-white">
        <SiteFooterColumns tone="dark" />
        <p className="mx-auto max-w-6xl border-t border-white/20 px-6 py-6 text-sm text-white/70">© 2027 NextChapter · Privacy · Terms · Security · Contact</p>
      </footer>
    </div>
  )
}

function Hero({ title, lead, button, second, note, picture }: { title: string; lead: string; button: string; second?: string; note: string; picture: ReactNode }) {
  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pt-6 pb-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pt-10 lg:pb-20 [&>*]:min-w-0">
      <div className="text-center lg:text-left">
        <h1 className="font-display text-5xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">{title}</h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground lg:mx-0">{lead}</p>
        <div className="mt-8 flex flex-col items-center gap-x-6 gap-y-2 sm:flex-row sm:justify-center lg:justify-start">
          <Link href="#" className={PILL}>{button}</Link>
          {second && <Link href="#" className={TEXT_LINK}>{second}</Link>}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{note}</p>
      </div>
      {picture}
    </section>
  )
}

function Section({ title, tint, children }: { title: string; tint?: boolean; children: ReactNode }) {
  return (
    <section className={tint ? 'bg-off-white py-16' : 'py-16'}>
      <div className="mx-auto max-w-6xl px-6">
        <h2 className={`mx-auto max-w-3xl text-center ${H2}`}>{title}</h2>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  )
}

function Three({ items, numbered }: { items: { title: string; body: string; link?: string }[]; numbered?: boolean }) {
  return (
    <ul className="grid gap-8 md:grid-cols-3">
      {items.map((x, i) => (
        <li key={x.title}>
          {numbered && <p aria-hidden className="font-display text-4xl font-semibold text-brand">{i + 1}</p>}
          <h3 className={`${H3} ${numbered ? 'mt-2' : ''}`}>{x.title}</h3>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">{x.body}</p>
          {x.link && <Link href="#" className={`mt-1 ${TEXT_LINK}`}>{x.link}</Link>}
        </li>
      ))}
    </ul>
  )
}

function Closing({ title, lead, button }: { title: string; lead: string; button: string }) {
  return (
    <section className="bg-navy py-16 text-center text-white">
      <div className="mx-auto max-w-2xl px-6">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
        <p className="mt-3 text-lg text-white/85">{lead}</p>
        <Link href="#" className={`mt-7 ${PILL}`}>{button}</Link>
      </div>
    </section>
  )
}

function Questions({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {items.map((f) => (
        <Disclosure key={f.q} title={f.q}><p className="text-base leading-relaxed text-muted-foreground">{f.a}</p></Disclosure>
      ))}
    </div>
  )
}

function ScoreSample() {
  return (
    <figure className="mx-auto w-full max-w-lg">
      <div className="rounded-3xl border border-border bg-white p-6 shadow-lg sm:p-8">
        <p className="text-sm font-semibold text-muted-foreground">Your hireability score</p>
        <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
          <span className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-tint-sky font-display text-5xl font-semibold text-ink">B</span>
          <p className="font-display text-xl leading-snug font-semibold text-ink">Most employers will read you as a fit. A few fixes would get you more callbacks.</p>
        </div>
        <p className="mt-6 text-sm font-semibold text-ink">Fix these first</p>
        <ul className="mt-2 space-y-2 text-base text-muted-foreground">
          <li>Put a number on what you did in your last two jobs.</li>
          <li>Name the three tools most of your target jobs ask for.</li>
        </ul>
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">Sample score</figcaption>
    </figure>
  )
}

export function Refresh2027Home() {
  return (
    <Page>
      <HomeHero />
      <section className="py-16">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 lg:grid-cols-2 lg:gap-14">
          <div className="text-center lg:text-left">
            <h2 className={H2}>Start with how employers read you</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground lg:mx-0">
              Add your résumé and see your hireability score: the grade, the reason for it and what to fix first. Your weekly plan starts from there.
            </p>
          </div>
          <ScoreSample />
        </div>
      </section>
      <HomePillars />
      <section className="py-14">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 className={H2}>Not job hunting?</h2>
          <p className="mt-3 text-lg text-muted-foreground">NextChapter also works with the organizations that help people get back to work.</p>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-2">
            {['Employers', 'Recruiters', 'Coaches', 'Colleges', 'Workforce boards', 'Non-profits'].map((x) => <li key={x}><Link href="#" className={TEXT_LINK}>{x}</Link></li>)}
          </ul>
        </div>
      </section>
      <Closing title="See where you stand today" lead="Free for Members, always. Add your résumé, no questions first." button={START_LABEL} />
    </Page>
  )
}

const FIRST_WEEK = [
  { day: 'Today', what: 'File for unemployment', why: 'Your claim usually starts the week you file.' },
  { day: 'Wednesday', what: 'Read your severance agreement', why: 'Do not sign until you know your deadline.' },
  { day: 'Friday', what: 'Compare health coverage', why: 'You have 60 days to choose COBRA.' },
]

export function Refresh2027LaidOff() {
  return (
    <Page>
      <Hero
        title="Laid off? Know what to do this week."
        lead="Tell us your state and your last day. You get a plan for the first week, in order, starting with the deadlines that cost people money."
        button="Get your first-week plan"
        note="Free. No résumé needed."
        picture={
          <figure className="mx-auto w-full max-w-lg">
            <Image src="/marketing/chris-home-office.webp" alt="A professional at his desk at home, planning his week on a laptop" width={800} height={800} priority className="aspect-[5/4] w-full rounded-3xl object-cover object-[center_25%]" />
            <div className="relative mx-3 -mt-16 rounded-2xl border border-border bg-white p-5 shadow-xl sm:mx-8 sm:-mt-28">
              <p className="text-sm font-semibold text-ink">Your first week <span className="font-normal text-muted-foreground">· sample plan</span></p>
              <ol className="mt-3 space-y-3">
                {FIRST_WEEK.map((x) => (
                  <li key={x.what} className="grid grid-cols-[5.5rem_1fr] text-sm">
                    <span className="font-semibold text-brand">{x.day}</span>
                    <span><span className="font-semibold text-ink">{x.what}</span><span className="block text-muted-foreground">{x.why}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          </figure>
        }
      />
      <Section title="Three things that can’t wait" tint>
        <Three items={[
          { title: 'Unemployment benefits', body: 'See what your state pays, for how many weeks, and how to file.', link: 'Find your state' },
          { title: 'Severance', body: 'See what is common, what to ask for and what you give up when you sign.', link: 'Check your severance' },
          { title: 'Health coverage', body: 'Compare keeping your old plan with buying a new one, using your own numbers.', link: 'Compare your options' },
        ]} />
      </Section>
      <Section title="Then, a search with a plan">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.25fr] lg:gap-14">
          <ul className="space-y-5 text-lg text-ink">
            {['One clear next step each week, with the reason for it.', 'Jobs marked as a fit or not, and why.', 'A coach who changes the plan when it stops working.'].map((x) => (
              <li key={x} className="flex gap-3"><Check aria-hidden className="mt-1 size-5 shrink-0 text-brand" />{x}</li>
            ))}
          </ul>
          <div>
            <div className="overflow-hidden rounded-2xl border border-border shadow-lg">
              <Image src="/marketing/home-plan.webp" alt="The member home page with this week’s progress and today’s next step" width={1560} height={1124} className="w-full" />
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">Sample data</p>
          </div>
        </div>
      </Section>
      <Section title="Common questions" tint>
        <Questions items={[
          { q: 'Is NextChapter free if I was laid off?', a: 'Yes. The first-week plan, your hireability score, the weekly plan and the AI career coach are free for job seekers.' },
          { q: 'What should I do first?', a: 'File for unemployment. Then read your severance agreement before you sign it, and compare your health coverage choices.' },
          { q: 'Will my old employer know?', a: 'No. Nothing you do here is shared with an employer unless you choose to share it.' },
        ]} />
      </Section>
      <Closing title="You don’t have to work it out alone" lead="Tell us your state and last day. Your plan starts with what is due first." button="Get your first-week plan" />
    </Page>
  )
}

export function Refresh2027Outplacement() {
  return (
    <Page org>
      <Hero
        title="Give everyone you let go a real path to their next job"
        lead="Each person gets coaching, a weekly plan and jobs that fit. You see totals, never what one person is doing."
        button="Start a pilot"
        second="Get the vendor scorecard"
        note="Up to 10 people at no charge."
        picture={
          <figure className="mx-auto w-full max-w-xl">
            <div className="overflow-hidden rounded-2xl border border-border shadow-xl">
              <Image src="/marketing/outplacement-reporting.webp" alt="Outplacement reporting for a sample cohort: seats, activated seats and engagement" width={1440} height={842} priority className="w-full" />
            </div>
            <figcaption className="mt-3 text-center text-xs text-muted-foreground">What your HR team sees. Sample data.</figcaption>
          </figure>
        }
      />
      <Section title="Built for all three sides of a layoff" tint>
        <Three items={[
          { title: 'The person leaving', body: 'Coaching, a plan for each week, AI training, and new directions if their old role is shrinking. Their profile and references stay theirs.' },
          { title: 'Your HR team', body: 'Seats, activation and engagement, in totals. Small groups are held back so nobody can be picked out.' },
          { title: 'Your legal team', body: 'A record for each seat showing the benefit was offered. It holds nothing about anyone’s job search.' },
        ]} />
      </Section>
      <Section title="How it works">
        <Three numbered items={[
          { title: 'Tell us about the reduction', body: 'We set up a pilot with you, then agree the plan, the seats and the term by contract.' },
          { title: 'Invite the people leaving', body: 'Add them one at a time or upload a list. Each person gets an invitation.' },
          { title: 'Follow the program', body: 'See the totals and download the record for each seat when legal needs it.' },
        ]} />
      </Section>
      <Section title="Common questions" tint>
        <Questions items={[
          { q: 'What can HR see about each person?', a: 'Who holds a seat and whether it is in use. HR never sees anyone’s activity, grade or progress.' },
          { q: 'Do you publish a placement rate?', a: 'No. We do not state a placement rate or a speed until we have outcome data to back it.' },
          { q: 'What happens when the contract ends?', a: 'Each person keeps their profile, their references and an alumni account. Your access to reporting ends.' },
          { q: 'Do you cover reductions outside the United States?', a: 'NextChapter is built for reductions in the United States. For many countries at once, a global provider may fit better.' },
        ]} />
      </Section>
      <section className="bg-navy py-16 text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Start with a pilot</h2>
            <p className="mt-3 text-lg text-white/85">Up to 10 people at no charge. We reply by email to set up a call.</p>
          </div>
          <form className="space-y-4 rounded-2xl bg-white p-6 text-ink sm:p-8">
            <label className="block text-sm font-semibold">Your name<input className={FIELD} autoComplete="name" /></label>
            <label className="block text-sm font-semibold">Work email<input type="email" className={FIELD} autoComplete="email" /></label>
            <label className="block text-sm font-semibold">Company<input className={FIELD} autoComplete="organization" /></label>
            <button type="button" className={`w-full ${PILL}`}>Start a pilot</button>
          </form>
        </div>
      </section>
    </Page>
  )
}
