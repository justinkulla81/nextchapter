import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { AssessmentCtaLabel } from '@/components/ab/AssessmentCtaLabel'
import { FAQ_CATEGORIES } from '@/components/faq-data'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { ClosingBand, RefreshHero, RefreshPage, RefreshQuestions, RefreshSection } from '@/components/marketing/refresh/parts'
import { ScoreSampleCard } from '@/components/marketing/refresh/ScoreSampleCard'
import { PILL, TEXT_LINK } from '@/components/marketing/refresh/styles'
import { STAGE_GUIDE, STAGE_ORDER, stageName } from '@/lib/journey/stage-guide'
import { MARKET_REALITY_START_HREF } from '@/lib/onboarding/resume-rule'
import { START_LABEL } from '@/lib/onboarding/start-label'

// /how-it-works in the 2027 look (owner, 2026-12-30): what happens, in order, with the screen for each step (sample data). Every step
// must be true of the product today: no Gmail or Calendar step while Google connect is off, and nothing called "verified" or "certified",
// because /dossier says we do not check what references say. The people in our pictures are fictional, so none is quoted as a member.

const TIMELINE = [
  { when: 'Now', what: 'Add your résumé', detail: 'No questions first.' },
  { when: 'A minute later', what: 'Tell us where to send your score', detail: 'We email a link to your free account.' },
  { when: 'First login', what: 'See your score', detail: 'And what to fix first.' },
  { when: 'Every week', what: 'Get your plan', detail: 'One clear next step at a time.' },
]

interface Step {
  id: string
  title: string
  body: string
  link?: { href: string; label: string }
  picture: ReactNode
}

function Screen({ src, alt, height, width = 1560 }: { src: string; alt: string; height: number; width?: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-lg">
      <Image src={src} alt={alt} width={width} height={height} sizes="(min-width: 1024px) 600px, 100vw" className="w-full" />
    </div>
  )
}

const STEPS: Step[] = [
  {
    id: 'score',
    title: 'See where you stand',
    body: 'Your hireability score is a letter grade for how employers will read your résumé right now, with the reason for it and what to fix first. A few answers later make it more accurate.',
    picture: <ScoreSampleCard />,
  },
  {
    id: 'plan',
    title: 'Get a plan for the week',
    body: 'Tell us your situation and what you want next. Each week you get one clear next step, the reason for it and a target you can hit.',
    picture: <Screen src="/marketing/home-plan.webp" height={1124} alt="The member home page: 105 of 150 minutes of search work done this week, and today’s note, “Tell 5 more people what you’re looking for”" />,
  },
  {
    id: 'work',
    title: 'Do the work, with help on each part',
    body: 'Every job says whether it fits you and why. You also get help reaching people you know, a course for the skill you are missing, and the benefits you may qualify for.',
    link: { href: '/jobs', label: 'Search jobs' },
    picture: <Screen src="/marketing/after-layoff-jobs-fit.webp" width={1620} height={1125} alt="The Find a job page: a search bar and a Chief Financial Officer role marked Good fit, with the reason" />,
  },
  {
    id: 'stalled',
    title: 'Change course when it stalls',
    body: 'Four weeks and 12 applications without an interview? The plan changes, and Vic, your AI coach, tells you what to try next and why.',
    link: { href: '/why-stuck', label: 'See why searches get stuck' },
    picture: <Screen src="/marketing/after-layoff-coach-stalled.webp" height={1185} alt="The member home page in week 4 of a search with 12 applications and no interviews, with the note “Widen your search by 150 jobs” and the reason" />,
  },
  {
    id: 'proof',
    title: 'Walk in with proof',
    body: 'Collect references and work samples in your Dossier and choose who sees it. A hiring manager gets evidence of how you work, not only a résumé.',
    link: { href: '/dossier', label: 'See a sample Dossier' },
    picture: <Screen src="/marketing/hiring-evidence-brief.webp" width={1440} height={1190} alt="What a hiring manager sees: why the candidate might fit, work history, work samples and gaps, with the name kept private until the candidate agrees" />,
  },
]

const QUESTIONS = ['Is NextChapter really free for me?', 'How long does it take to get my score?', 'Who can see my profile and my Grade?', 'Will my current employer find me on here?']
const FAQ = FAQ_CATEGORIES.flatMap((c) => c.items).filter((i) => QUESTIONS.includes(i.question)).map((i) => ({ q: i.question, a: i.answer }))

function Start({ placement }: { placement: 'hero' | 'closing' }) {
  return (
    <TrackedLink href={MARKET_REALITY_START_HREF} event="how_it_works_cta_clicked" properties={{ placement }} className={PILL}>
      <AssessmentCtaLabel>{START_LABEL}</AssessmentCtaLabel>
    </TrackedLink>
  )
}

export function HowItWorks({ title }: { title: string }) {
  return (
    <RefreshPage>
      <RefreshHero
        title={title}
        lead="Add your résumé and see how employers read it. Then get a plan for each week: the jobs to apply to, the people to contact and the skills to learn, until you are back at work."
        action={<Start placement="hero" />}
        note="Free for Members, always."
        picture={
          <figure className="mx-auto w-full max-w-lg">
            <Image src="/marketing/chris-coffee-shop.webp" alt="A man smiling as he talks with someone over a laptop in a café" width={800} height={800} priority sizes="(min-width: 1024px) 500px, 100vw" className="aspect-[5/4] w-full rounded-3xl object-cover object-[center_25%]" />
            <div className="relative mx-3 -mt-12 rounded-2xl border border-border bg-white p-5 shadow-xl sm:mx-8 sm:-mt-24">
              <p className="text-sm font-semibold text-ink">What happens when you start</p>
              <ol className="mt-3 space-y-3">
                {TIMELINE.map((x) => (
                  <li key={x.what} className="grid grid-cols-[6.5rem_1fr] text-sm">
                    <span className="font-semibold text-brand">{x.when}</span>
                    <span><span className="font-semibold text-ink">{x.what}</span><span className="block text-muted-foreground">{x.detail}</span></span>
                  </li>
                ))}
              </ol>
            </div>
          </figure>
        }
      />
      <RefreshSection title="From your résumé to your next job" tint>
        <ol className="space-y-16 lg:space-y-20">
          {STEPS.map((s, i) => (
            <li key={s.id} className={`grid items-center gap-6 lg:gap-14 [&>*]:min-w-0 ${i % 2 === 1 ? 'lg:grid-cols-[1.25fr_1fr]' : 'lg:grid-cols-[1fr_1.25fr]'}`}>
              <div className={i % 2 === 1 ? 'lg:order-2' : ''}>
                <p className="text-base font-semibold text-brand">Step {i + 1}</p>
                <h3 className="mt-2 font-display text-2xl leading-tight font-semibold text-balance text-ink sm:text-3xl">{s.title}</h3>
                <p className="mt-3 max-w-md text-base leading-relaxed text-muted-foreground">{s.body}</p>
                {s.link && (
                  <TrackedLink href={s.link.href} event="refresh_page_link_clicked" properties={{ page: 'how-it-works', href: s.link.href }} className={`mt-2 ${TEXT_LINK}`}>
                    {s.link.label}
                  </TrackedLink>
                )}
              </div>
              <div className={i % 2 === 1 ? 'lg:order-1' : ''}>{s.picture}</div>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-center text-xs text-muted-foreground">Screens show sample data.</p>
      </RefreshSection>
      <RefreshSection title="The plan follows where you are">
        <ul className="grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
          {STAGE_ORDER.map((stage) => (
            <li key={stage}>
              <p className="text-sm font-semibold text-brand">{stageName(stage)}</p>
              <h3 className="mt-1 text-lg font-semibold text-ink">{STAGE_GUIDE[stage].marketing.headline}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{STAGE_GUIDE[stage].marketing.body}</p>
            </li>
          ))}
        </ul>
      </RefreshSection>
      <RefreshSection title="Common questions" tint>
        <RefreshQuestions items={FAQ} />
        <p className="mt-6 text-center"><Link prefetch={false} href="/faq" className={TEXT_LINK}>See all questions</Link></p>
      </RefreshSection>
      <ClosingBand title="Start with your score" lead="Add your résumé, no questions first. Free for Members, always." action={<Start placement="closing" />} />
    </RefreshPage>
  )
}
