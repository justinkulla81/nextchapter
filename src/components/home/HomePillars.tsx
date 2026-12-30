import Image from 'next/image'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { FUNDING_STATS } from '@/lib/benefits/public-stats'

// What NextChapter gives a member, in the owner's five words (2026-12-30): structure, support, jobs, learning, resources. Each has
// the member screen it is about (sample data) and one link. The home-*.webp screens are captured from /dev-preview
// (home/today-paper, learn/learn/skills-short, learn/funding-live); recapture them when those pages change.

const PILLARS = [
  {
    id: 'structure',
    name: 'Structure',
    title: 'Know what to do every week.',
    body: 'Losing a job takes away your routine. You get a weekly plan with one clear next step, the reason for it, and a target you can hit.',
    src: '/marketing/home-plan.webp',
    alt: 'The member home page: 105 of 150 minutes of search work done this week, and today’s note, “Tell 5 more people what you’re looking for”',
    width: 1560,
    height: 1124,
    link: { href: '/how-it-works', label: 'See how it works' },
  },
  {
    id: 'support',
    name: 'Support',
    title: 'A coach who notices when you’re stuck.',
    body: 'Vic, your AI coach, follows your applications, your networking and your learning. When the search stalls, the plan changes, and you are told why.',
    src: '/marketing/after-layoff-coach-stalled.webp',
    alt: 'The member home page in week 4 of a search with 12 applications and no interviews, with the note “Widen your search by 150 jobs” and the reason',
    width: 1560,
    height: 1185,
    link: { href: '/why-stuck', label: 'See why searches get stuck' },
  },
  {
    id: 'jobs',
    name: 'Jobs',
    title: 'Jobs that fit you, and why.',
    body: 'Every job says whether it fits your background and the reason, so you spend your time on the ones worth applying to.',
    src: '/marketing/after-layoff-jobs-fit.webp',
    alt: 'The Find a job page: a search bar and a Chief Financial Officer role marked Good fit, with the reason',
    width: 1620,
    height: 1125,
    link: { href: '/jobs', label: 'Search jobs' },
  },
  {
    id: 'learning',
    name: 'Learning',
    title: 'Learn the skill that opens the most jobs.',
    body: 'See which skills the jobs you want ask for and you have not shown yet, with a course for each. AI skills included.',
    src: '/marketing/home-learning.webp',
    alt: 'The Skills and courses page: the biggest gap, supply chain analytics, asked for by 18 of 40 jobs that fit, with a course to start',
    width: 1560,
    height: 1124,
    link: { href: '/ai-courses', label: 'See AI courses' },
  },
  {
    id: 'resources',
    name: 'Resources',
    title: 'Find the money and help you qualify for.',
    body: `Unemployment, health coverage, tuition, relocation and tax help. We track ${FUNDING_STATS.tracked.toLocaleString('en-US')} programs and show you the ones that fit your state and situation.`,
    src: '/marketing/home-resources.webp',
    alt: 'The funding page: six programs that fit, starting with Marketplace health coverage after a job loss, with who qualifies and how to apply',
    width: 1560,
    height: 1123,
    link: { href: '/funding', label: 'See the programs' },
  },
]

export function HomePillars() {
  return (
    <section aria-labelledby="home-pillars-heading" className="bg-off-white py-16 lg:py-20">
      <div className="mx-auto max-w-6xl px-6">
        <h2 id="home-pillars-heading" className="mx-auto max-w-3xl text-center font-display text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl">
          Everything you need between jobs, in one place
        </h2>
        <div className="mt-12 space-y-16 lg:space-y-20">
          {PILLARS.map((p, i) => (
            <div key={p.id} className={`grid items-center gap-6 lg:gap-14 [&>*]:min-w-0 ${i % 2 === 1 ? 'lg:grid-cols-[1.25fr_1fr]' : 'lg:grid-cols-[1fr_1.25fr]'}`}>
              <div className={i % 2 === 1 ? 'lg:order-2' : ''}>
                <p className="text-base font-semibold text-brand">{p.name}</p>
                <h3 className="mt-2 font-display text-2xl leading-tight font-semibold text-balance text-ink sm:text-3xl">{p.title}</h3>
                <p className="mt-3 max-w-md text-base leading-relaxed text-muted-foreground">{p.body}</p>
                <TrackedLink
                  href={p.link.href}
                  event="homepage_pillar_clicked"
                  properties={{ pillar: p.id, href: p.link.href }}
                  className="mt-4 inline-block text-base font-semibold text-brand underline underline-offset-4"
                >
                  {p.link.label}
                </TrackedLink>
              </div>
              <div className={`overflow-hidden rounded-2xl border border-border bg-white shadow-lg ${i % 2 === 1 ? 'lg:order-1' : ''}`}>
                <Image src={p.src} alt={p.alt} width={p.width} height={p.height} sizes="(min-width: 1024px) 600px, 100vw" className="w-full" />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center text-xs text-muted-foreground">Screens show sample data.</p>
      </div>
    </section>
  )
}
