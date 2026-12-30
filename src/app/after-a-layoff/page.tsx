import { LAYOFFS_AND_DISCHARGES } from '@/lib/facts/current-figures'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Logo } from '@/components/Logo'
import { AfterLayoffRetry } from '@/components/marketing/AfterLayoffRetry'
import { AfterLayoffStart } from '@/components/marketing/AfterLayoffStart'
import { UnemploymentStart } from '@/components/marketing/UnemploymentStart'
import { companyFromLink } from '@/lib/layoffs/let-go-company'
import { unemploymentStates } from '@/lib/marketing/unemployment-start'
import { canonical } from '@/lib/seo/canonical'
import { FOUNDER_LINE } from '@/lib/marketing/founder-line'

// The page the owner sends to people who were just let go (LinkedIn, direct). One job (owner, 2026-12-30): get their email and get them
// started on their transition. The offer is a plan for their first week; the email sends it and goes straight into registration, with
// "laid off" already answered. That is the November 2026 version's path (8 emails, 7 registered); an email-free employer list and a job
// search in between were tried on 2026-12-30 and dropped. A link can name the company, /after-a-layoff?company=oracle. The link's
// ?utm_source=<who> is kept as the source ("after-a-layoff:<who>"; ":li", LinkedIn, when the link has no tag). The four feature rows are
// the owner's value proposition: personalized job search, the AI coach, career exploration, fractional work. The images are the member
// screens with sample data. Kept out of the index: it is reached by link, not by search.
export const metadata: Metadata = {
  title: 'Laid off? Start your next chapter today | NextChapter',
  description: 'Get a plan for your first week by email, then a free account that finds the jobs that fit you and coaches you through the search.',
  ...canonical('/after-a-layoff'),
  robots: { index: false, follow: true },
}

interface Feature {
  id: string
  eyebrow: string
  title: string
  body: string
  points: string[]
  src: string
  alt: string
  caption: string
  width: number
  height: number
}

const FEATURES: Feature[] = [
  {
    id: 'jobs',
    eyebrow: 'Personalized job search',
    title: 'Jobs that fit you, with the reason for each.',
    body: 'Stop scrolling a board that treats you like everyone else. Every role tells you whether it fits and why.',
    points: [
      'A plain reason on every job: “You have led finance at a company this size.”',
      'Two quick answers sharpen the match, and you see how many more jobs they open up.',
      'Save a job, apply, or say “not for me” in one click.',
    ],
    src: '/marketing/after-layoff-jobs-fit.webp',
    alt: 'The NextChapter Find a job screen: a search bar, a “Better jobs for you” panel, a Chief Financial Officer role marked Good fit with the reason, and the Why this fits you panel',
    caption: 'Find a job: every role says why it fits you.',
    width: 1620,
    height: 1125,
  },
  {
    id: 'coach',
    eyebrow: 'AI coaching',
    title: 'A coach that knows your whole search, and changes the plan when it stalls.',
    body: 'Your coach, Victoria (disclosed as AI), works from your résumé, your applications, your networking and your learning. Four weeks and no interviews? You get different things to try, not the same reminder again.',
    points: [
      'Every note says why you are seeing it: “Four weeks and 12 applications without an interview usually means the search is too narrow.”',
      'You choose how you are coached: pushed hard, casual or supported.',
      'A weekly check-in adjusts your plan. Your answer is never shown to employers or recruiters.',
    ],
    src: '/marketing/after-layoff-coach-stalled.webp',
    alt: 'The NextChapter Home screen in week 4 of a search with 12 applications and no interviews, with the coach note “Widen your search by 150 jobs” and the reason',
    caption: 'Your week: the plan changes as your search does.',
    width: 1560,
    height: 1185,
  },
  {
    id: 'explore',
    eyebrow: 'Career exploration',
    title: 'See the other roles you could do, and what it takes to get there.',
    body: 'A firing can be the push to look at a different kind of job. See roles close to yours before you decide.',
    points: [
      'What carries over from your background, and what is missing.',
      'Pay and growth for each role, and the open jobs near you.',
      'Funded training in your state to close the gap.',
    ],
    src: '/marketing/after-layoff-explore-roles.webp',
    alt: 'The NextChapter Other roles you could do screen: Chief of Staff and Program Director, Healthcare, each with what carries over, what is missing, median pay, growth and funded programs',
    caption: 'Other roles you could do: what carries over and what is missing.',
    width: 1560,
    height: 1110,
  },
  {
    id: 'fractional',
    eyebrow: 'Fractional and independent work',
    title: 'Work while you search: fractional, interim and independent.',
    body: 'Not every next chapter is a full-time job. If you want to consult, take interim roles or run a fractional practice, your home screen is built for it.',
    points: [
      'See clients and engagements instead of job applications.',
      'Reminders for renewals and referrals, in time.',
      'Want a full-time role instead? It is one click.',
    ],
    src: '/marketing/after-layoff-fractional-home.webp',
    alt: 'The NextChapter Home screen for fractional and independent work: day rate, days a week open, next renewal, and a note to ask a client about renewing early',
    caption: 'Fractional and independent work: clients, renewals and your day rate.',
    width: 1560,
    height: 1185,
  },
]

const STEPS = [
  { title: 'Enter your email', body: 'We send your plan for the first week, starting with unemployment in your state.' },
  { title: 'Answer a few questions', body: 'What you want next and where. Add your résumé now or later. It takes about five minutes.' },
  { title: 'Open your free account', body: 'See the jobs that fit you and what to do this week. Add a résumé to get your hireability score.' },
]

const FAQ = [
  { q: 'Is it free?', a: 'Yes. NextChapter is free for Members, always.' },
  { q: 'Is it for me if I was fired, not laid off?', a: 'Yes. NextChapter is for anyone out of work, however it happened: laid off or let go, resigned, or taking a break.' },
  { q: 'Do I need a résumé?', a: 'No. You can start without one and add it later.' },
  { q: 'Is the coach a person?', a: 'No. Your coach, Victoria, is AI, and we say so.' },
  { q: 'What do you do with my email?', a: 'We send your first-week plan and use it to set up your free account. You can unsubscribe from any email we send.' },
]

function Shot({ f }: { f: Feature }) {
  return (
    <figure className="min-w-0">
      <div className="overflow-hidden rounded-xl border border-border bg-white shadow-lg">
        <Image src={f.src} alt={f.alt} width={f.width} height={f.height} sizes="(min-width: 1024px) 520px, 100vw" className="w-full" />
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">{f.caption} Sample data.</figcaption>
    </figure>
  )
}

export default async function AfterALayoffPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const utmSource = typeof sp.utm_source === 'string' ? sp.utm_source.slice(0, 80) : null
  // A company we do not hold, or a failed read, opens the page without a name.
  const company = typeof sp.company === 'string' && sp.company ? await companyFromLink(sp.company).catch(() => null) : null
  const states = unemploymentStates()
  return (
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center px-6 py-5">
          <Link href="/" aria-label="NextChapter home">
            <Logo className="text-2xl" />
          </Link>
        </div>
      </header>

      <main>
        <section aria-labelledby="fired-heading" className="bg-tint-sky py-16 sm:py-24">
          <AfterLayoffRetry utmSource={utmSource}>
            <AfterLayoffStart states={states} company={company} utmSource={utmSource} />
          </AfterLayoffRetry>
        </section>

        <section aria-label="What happens when you start">
          <div className="mx-auto max-w-6xl px-6 py-14">
            <h2 className="font-display text-3xl font-semibold text-ink">What happens when you start</h2>
            <ol className="mt-6 grid gap-6 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-tint-sky text-base font-semibold text-brand">{i + 1}</span>
                  <div>
                    <p className="text-base font-semibold text-ink">{s.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-label="Why a résumé is not enough">
          <div className="mx-auto max-w-6xl px-6 pt-16 text-center">
            <p className="mx-auto max-w-3xl font-display text-2xl leading-snug font-semibold text-balance text-ink sm:text-3xl">
              A hiring manager scores you on 15 things. A résumé speaks to 2 of them.
            </p>
            <p className="mx-auto mt-3 max-w-2xl text-base text-muted-foreground">
              NextChapter works from your applications, your networking and your learning, not just your résumé, and tailors every step to you.
            </p>
            <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">
              You are not the only one: BLS counted {LAYOFFS_AND_DISCHARGES.millions} million layoffs and discharges from {LAYOFFS_AND_DISCHARGES.period}.
            </p>
          </div>
        </section>

        <div className="mx-auto w-full max-w-6xl space-y-16 px-6 py-16">
          {FEATURES.map((f, i) => (
            <section key={f.id} id={f.id} aria-labelledby={`${f.id}-title`} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14 [&>*]:min-w-0">
              <div className={i % 2 === 1 ? 'lg:order-2' : ''}>
                <p className="text-sm font-semibold tracking-widest text-brand uppercase">{f.eyebrow}</p>
                <h2 id={`${f.id}-title`} className="mt-2 font-display text-3xl leading-tight font-semibold text-balance text-ink">{f.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{f.body}</p>
                <ul className="mt-4 space-y-2">
                  {f.points.map((pt) => (
                    <li key={pt} className="flex gap-3 text-base leading-relaxed text-ink">
                      <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand" />
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={i % 2 === 1 ? 'lg:order-1' : ''}>
                <Shot f={f} />
              </div>
            </section>
          ))}
        </div>

        <div className="bg-tint-sky px-6 py-16">
          <UnemploymentStart states={states} />
          <p className="mx-auto mt-6 max-w-3xl text-sm text-ink">
              Also free: the money side of a job loss, with tools for{' '}
              <Link href="/tools/layoff-deadlines" className="font-semibold text-brand underline underline-offset-4">unemployment and health-coverage deadlines</Link>
              {' '}and{' '}
              <Link href="/tools/severance-calculator" className="font-semibold text-brand underline underline-offset-4">severance</Link>.
            </p>
        </div>

        <section aria-label="Questions" className="mx-auto w-full max-w-6xl px-6 py-14">
          <h2 className="font-display text-3xl font-semibold text-ink">Questions</h2>
          <dl className="mt-6 grid gap-x-12 gap-y-6 md:grid-cols-2">
            {FAQ.map((f) => (
              <div key={f.q}>
                <dt className="text-base font-semibold text-ink">{f.q}</dt>
                <dd className="mt-1 text-base leading-relaxed text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-10 max-w-xl text-sm text-muted-foreground">{FOUNDER_LINE}</p>
          <a href="#fired-heading" className="mt-4 inline-block text-base font-semibold text-brand underline underline-offset-4">Back to the top to start</a>
        </section>
      </main>

      <footer className="mx-auto mt-auto w-full max-w-6xl px-6 pb-10 text-sm text-muted-foreground">
        <div className="border-t border-border pt-6">
          <Link href="/how-it-works" className="underline underline-offset-4">How it works</Link>
          {' · '}
          <Link href="/privacy-policy" className="underline underline-offset-4">Privacy policy</Link>
        </div>
      </footer>
    </div>
  )
}
