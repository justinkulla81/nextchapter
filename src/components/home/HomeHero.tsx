import Image from 'next/image'
import { Check } from 'lucide-react'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { AssessmentCtaLabel } from '@/components/ab/AssessmentCtaLabel'
import { MARKET_REALITY_START_HREF } from '@/lib/onboarding/resume-rule'

// The top of the homepage: who it is for, what it is and one orange action. The words are the owner's (2026-12-30): a tool for
// unemployed professionals that gives structure, support, jobs, learning and resources to get back to work faster. The picture
// shows the product: a member, this week's plan, and a note from Vic. Sample data, and Vic is named as AI.

const PLAN = [
  { label: 'File for unemployment', done: true },
  { label: 'Apply to 3 jobs that fit', done: true },
  { label: 'Message 5 people you know', done: false },
  { label: 'Finish one AI lesson', done: false },
]

export function HomeHero() {
  return (
    <section aria-labelledby="home-hero-heading" className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pt-6 pb-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pt-10 lg:pb-20 [&>*]:min-w-0">
      <div className="text-center lg:text-left">
        <h1 id="home-hero-heading" className="font-display text-5xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">
          Laid off? Get back to work faster.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground lg:mx-0">
          NextChapter gives unemployed professionals the structure, support, jobs, learning and resources to land the next role, all in one place.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
          <TrackedLink
            href={MARKET_REALITY_START_HREF}
            event="homepage_cta_clicked"
            properties={{ cta: 'hero_assessment', variant: 'back_to_work' }}
            className="inline-flex h-14 items-center rounded-full bg-action px-8 text-base font-semibold text-action-foreground hover:brightness-95"
          >
            <AssessmentCtaLabel>Get your hireability score</AssessmentCtaLabel>
          </TrackedLink>
          <TrackedLink
            href="/jobs"
            event="homepage_cta_clicked"
            properties={{ cta: 'hero_search_jobs', variant: 'back_to_work' }}
            className="inline-flex h-14 items-center px-4 text-base font-semibold text-brand underline underline-offset-4"
          >
            Search jobs
          </TrackedLink>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">Free for Members, always. Add your résumé, no questions first.</p>
      </div>

      <figure className="relative mx-auto w-full max-w-lg pb-24 sm:pb-16">
        <Image
          src="/marketing/sarah-kitchen-laptop.webp"
          alt="A professional at her kitchen table working on her job search on a laptop"
          width={800}
          height={800}
          priority
          sizes="(min-width: 1024px) 500px, 100vw"
          className="aspect-[5/4] w-full rounded-3xl object-cover object-[center_30%] lg:aspect-square"
        />
        <div className="absolute right-0 bottom-0 w-60 rounded-2xl border border-border bg-white p-4 shadow-xl sm:-right-4 sm:w-64">
          <p className="text-sm font-semibold text-ink">Your plan this week</p>
          <ul className="mt-2.5 space-y-2">
            {PLAN.map((p) => (
              <li key={p.label} className="flex items-center gap-2 text-sm text-ink">
                <span aria-hidden className={`flex size-4 shrink-0 items-center justify-center rounded-full ${p.done ? 'bg-brand text-white' : 'border border-muted-foreground/50'}`}>
                  {p.done && <Check className="size-3" />}
                </span>
                {p.label}
                {p.done && <span className="sr-only"> (done)</span>}
              </li>
            ))}
          </ul>
        </div>
        <div className="absolute bottom-40 left-0 hidden w-60 items-start gap-3 rounded-2xl border border-border bg-white p-3 shadow-xl sm:-left-6 sm:bottom-6 sm:flex lg:hidden xl:flex">
          <Image src="/marketing/victoria-headshot-v4.jpg" alt="" width={44} height={44} className="size-11 shrink-0 rounded-full object-cover object-top" />
          <div className="text-sm">
            <p className="font-semibold text-ink">Vic, your AI coach</p>
            <p className="mt-0.5 text-muted-foreground">Two down. Next, tell five people what you’re looking for.</p>
          </div>
        </div>
      </figure>
    </section>
  )
}
