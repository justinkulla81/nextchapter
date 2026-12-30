import Image from 'next/image'
import { Check } from 'lucide-react'
import { PersonaOnboardingCta } from '@/components/start/PersonaOnboardingCta'
import { RelatedLinks } from '@/components/seo/RelatedLinks'
import { ClosingBand, RefreshHero, RefreshPage, RefreshQuestions, RefreshSection, Three } from '@/components/marketing/refresh/parts'

// /start/laid-off in the 2027 look (owner, 2026-12-30). The button opens the question flow, which starts from the state and the last day.

const FIRST_WEEK = [
  { day: 'Today', what: 'File for unemployment', why: 'Your claim usually starts the week you file.' },
  { day: 'Wednesday', what: 'Read your severance agreement', why: 'Do not sign until you know your deadline.' },
  { day: 'Friday', what: 'Compare health coverage', why: 'You have 60 days to choose COBRA.' },
]

const DEADLINES = [
  { title: 'Unemployment benefits', body: 'See what your state pays, for how many weeks, and how to file.', link: { label: 'Find your state', href: '/unemployment-benefits' } },
  { title: 'Severance', body: 'See what is common, what to ask for and what you give up when you sign.', link: { label: 'Check your severance', href: '/tools/severance-calculator' } },
  { title: 'Health coverage', body: 'Compare keeping your old plan with buying a new one, using your own numbers.', link: { label: 'Compare your options', href: '/tools/cobra-vs-aca-calculator' } },
]

const SEARCH = [
  'One clear next step each week, with the reason for it.',
  'Jobs marked as a fit or not, and why.',
  'An AI coach who changes the plan when it stops working.',
]

function Start({ placement }: { placement: 'hero' | 'closing' }) {
  return <PersonaOnboardingCta persona="laid-off" situation="just_laid_off" label="Get your first-week plan" placement={placement} pill />
}

export function LaidOffPage({ title, faq }: { title: string; faq: { q: string; a: string }[] }) {
  return (
    <RefreshPage>
      <RefreshHero
        title={title}
        lead="Tell us your state and your last day. You get a plan for the first week, in order, starting with the deadlines that cost people money."
        action={<Start placement="hero" />}
        note="Free. No résumé needed."
        picture={
          <figure className="mx-auto w-full max-w-lg">
            <Image src="/marketing/chris-home-office.webp" alt="A professional at his desk at home, planning his week on a laptop" width={800} height={800} priority sizes="(min-width: 1024px) 500px, 100vw" className="aspect-[5/4] w-full rounded-3xl object-cover object-[center_25%]" />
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
      <RefreshSection title="Three things that can’t wait" tint>
        <Three items={DEADLINES} page="laid-off" />
      </RefreshSection>
      <RefreshSection title="Then, a search with a plan">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.25fr] lg:gap-14 [&>*]:min-w-0">
          <ul className="space-y-5 text-lg text-ink">
            {SEARCH.map((x) => <li key={x} className="flex gap-3"><Check aria-hidden className="mt-1 size-5 shrink-0 text-brand" />{x}</li>)}
          </ul>
          <div>
            <div className="overflow-hidden rounded-2xl border border-border shadow-lg">
              <Image src="/marketing/home-plan.webp" alt="The member home page with this week’s progress and today’s next step" width={1560} height={1124} sizes="(min-width: 1024px) 600px, 100vw" className="w-full" />
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">Sample data</p>
          </div>
        </div>
      </RefreshSection>
      <RefreshSection title="Common questions" tint>
        <RefreshQuestions items={faq} />
        <div className="mx-auto max-w-3xl"><RelatedLinks path="/start/laid-off" /></div>
      </RefreshSection>
      <ClosingBand title="You don’t have to work it out alone" lead="Tell us your state and last day. Your plan starts with what is due first." action={<Start placement="closing" />} />
    </RefreshPage>
  )
}
