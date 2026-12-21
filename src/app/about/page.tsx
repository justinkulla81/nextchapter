import fs from 'node:fs'
import path from 'node:path'
import Image from 'next/image'
import Link from 'next/link'
import type { Metadata } from 'next'
import { StructuredData } from '@/components/StructuredData'
import { PublicSiteHeader, PublicSiteFooter } from '@/components/marketing/PublicSiteChrome'
import { AboutContactForm } from '@/components/marketing/SearchQuestionForm'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { COMPANY_LINKEDIN_URL, COMPANY_X_URL, FOUNDER_LINKEDIN_URL } from '@/lib/contact/constants'
import { FACTS } from '@/lib/seo/facts'
import { organizationJsonLd, personJsonLd } from '@/lib/seo/jsonld'
import { fitDescription } from '@/lib/seo/templates'

const TITLE = 'About: the leading job transition platform'
const DESCRIPTION = `${FACTS.name} is ${FACTS.tagline.charAt(0).toLowerCase()}${FACTS.tagline.slice(1)} Founded by ${FACTS.founder.name}, a serial education technology founder, operator and investor. MIT, Harvard, Carnegie Mellon.`

export const metadata: Metadata = {
  title: TITLE,
  description: fitDescription(DESCRIPTION),
  alternates: { canonical: '/about' },
  openGraph: { title: 'About NextChapter: the leading job transition platform', description: DESCRIPTION, url: 'https://launchyournextchapter.com/about' },
}

// Founder headshot (square, shown with rounded corners). Without the file the
// founder section shows initials.
const PHOTO_PATH = '/images/team/justin-kulla.jpg'
const hasPhoto = fs.existsSync(path.join(process.cwd(), 'public', PHOTO_PATH))

const jsonLd = organizationJsonLd({
  founder: personJsonLd(),
  knowsAbout: [
    'AI job search', 'Career transitions', 'Career exploration', 'Career pathways',
    'Education technology', 'EdTech', 'Workforce technology', 'Retraining', 'Reskilling', 'Upskilling',
    'AI skills', 'AI upskilling', 'AI literacy', 'AI skills training', 'Skills gap analysis',
    'Skills-based hiring', 'Skills taxonomy', 'Personalized curriculum', 'Personalized learning paths',
    'Adaptive learning', 'Workforce development', 'WIOA', 'Workforce boards',
    'Rapid response', 'Dislocated workers', 'Outplacement', 'Staffing and recruiting technology', 'Talent marketplace',
    'Career services', 'Lifelong learning', 'Learning and development', 'Employee retention',
    'Credentials and certificates', 'Apprenticeships and earn-and-learn', 'Labor market data',
    'AI and job loss', 'AI displacement', 'Future of work', 'Long-term unemployment',
    'Age-related unemployment', 'Parental and family leave',
  ],
})

const PILLARS = [
  { kicker: 'AI job search', title: 'AI agents run the search', body: 'They find matching roles, track every application, response and rejection, and tell you what to do next.' },
  { kicker: 'Career exploration', title: 'Know which jobs you can get', body: 'The Market Reality Assessment shows how employers read your background and which roles and titles fit.' },
  { kicker: 'Education & retraining', title: 'Train only where it pays off', body: 'Career pathways that show the skills and credentials employers are hiring for, and nothing extra.' },
  { kicker: 'Workforce development', title: 'Move people into jobs at scale', body: 'Outplacement firms, workforce boards, non-profits and employers manage cohorts and report placement results.' },
]

const CANDIDATES = [
  'Laid off, or watching AI change your job',
  'Out of work for six months or more',
  'Experienced, and hearing “overqualified”',
  'Returning from parental or family leave',
  'Exploring a real career change',
]

const ORGANIZATIONS: { label: string; href: string }[] = [
  { label: 'Outplacement and career transition firms', href: '/outplacement' },
  { label: 'Government workforce boards', href: '/government-workforce' },
  { label: 'Non-profits and training providers', href: '/nonprofits' },
  { label: 'Employers and HR teams', href: '/outplacement' },
  { label: 'Career coaches and recruiters', href: '/coaches' },
]

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <rect width="24" height="24" rx="4" fill="#0a66c2" />
      <path fill="#fff" d="M7.1 9.6h2.3V17H7.1zM8.2 6a1.3 1.3 0 1 1 0 2.7 1.3 1.3 0 0 1 0-2.7zm2.6 3.6H13v1c.3-.6 1.1-1.2 2.3-1.2 2.4 0 2.9 1.6 2.9 3.7V17h-2.3v-3.5c0-.8 0-1.9-1.2-1.9s-1.4.9-1.4 1.8V17h-2.3z" />
    </svg>
  )
}

const EYEBROW = 'text-xs font-bold uppercase tracking-[0.1em] text-brand'
const H2 = 'mt-2 max-w-2xl text-balance text-2xl font-bold tracking-tight text-navy sm:text-3xl'

export default function AboutPage() {
  return (
    <div className="flex flex-1 flex-col bg-white">
      <StructuredData data={jsonLd} />
      <PublicSiteHeader current="about" />

      <main>
        {/* What NextChapter is */}
        <section className="bg-gradient-to-b from-off-white to-white">
          <div className="mx-auto max-w-6xl px-6 pt-16 pb-10 sm:pt-20">
            <p className={EYEBROW}>About NextChapter</p>
            <h1 className="mt-3 max-w-3xl text-balance text-4xl font-bold tracking-tight text-navy sm:text-6xl">
              The leading job transition platform
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
              NextChapter is the leading job transition platform for white-collar workers, and it gets people back to work faster. Our AI runs the job search, shows people which careers fit,
              and points them to the retraining that actually gets them hired. Employers, workforce boards and
              outplacement firms use NextChapter to move their people into new jobs at scale.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <TrackedLink
                href="/onboarding/desire"
                event="about_cta_clicked"
                properties={{ cta: 'hero_start', audience: 'candidate' }}
                className="inline-flex items-center justify-center rounded-lg bg-action px-5 py-3 text-sm font-semibold text-action-foreground hover:brightness-95"
              >
                Start your next chapter
              </TrackedLink>
              <TrackedLink
                href="/contact?as=organization"
                event="about_cta_clicked"
                properties={{ cta: 'hero_work_with_us', audience: 'organization' }}
                className="inline-flex items-center justify-center rounded-lg border border-light-gray bg-white px-5 py-3 text-sm font-semibold text-navy hover:bg-off-white"
              >
                Work with us
              </TrackedLink>
            </div>
          </div>
        </section>

        {/* Mission and vision: the owner's wording (CLAUDE.md), word for word */}
        <section aria-labelledby="mission">
          <div className="mx-auto max-w-6xl px-6 pt-8 pb-8">
            <p className={EYEBROW}>Our mission</p>
            <h2 id="mission" className={H2}>Our mission is to ensure every person knows the dignity of work.</h2>
            <p className={`${EYEBROW} mt-8`}>Our vision</p>
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-foreground/85">
              Jobs sustain people, communities and economies. But work is changing faster than anyone can keep up with alone. We
              envision a job market where communities come together, so every person has the support, resources and opportunities
              to take their next step.
            </p>
          </div>
        </section>

        {/* The problem */}
        <section>
          <div className="mx-auto max-w-6xl px-6 pt-8 pb-16">
            <p className={EYEBROW}>The problem</p>
            <h2 className={H2}>Losing a job is common. Finding the next one takes too long.</h2>
            <div className="mt-4 max-w-2xl space-y-4 text-base leading-relaxed text-foreground/85">
              <p>
                AI is changing which jobs exist and how people get hired, in many industries. People who are out of work for six months
                or more find it harder to get hired with every month that passes. Workers over 50 face age-related
                unemployment. Parents returning from parental and family leave have to explain the gap on their résumé.
              </p>
              <p>
                Most career help is a résumé review and a few coaching calls. It doesn’t tell people which jobs they can
                actually get, what training is worth their time, or how to run a search that produces interviews.
                NextChapter does.
              </p>
            </div>
          </div>
        </section>

        {/* What we do */}
        <section className="bg-off-white">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <p className={EYEBROW}>What we do</p>
            <h2 className={H2}>AI, career education and workforce tools in one platform</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PILLARS.map((p) => (
                <div key={p.kicker} className="rounded-xl border border-light-gray bg-white p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-light-blue">{p.kicker}</p>
                  <h3 className="mt-2 text-base font-semibold text-navy">{p.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Education technology positioning */}
        <section>
          <div className="mx-auto max-w-6xl px-6 pt-16">
            <p className={EYEBROW}>Education technology</p>
            <h2 className={H2}>Workforce technology for retraining, reskilling and upskilling</h2>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-foreground/85">
              NextChapter is an education technology and workforce technology company. Its AI platform handles retraining, reskilling and upskilling: it
              compares each person’s skills with the roles employers are hiring for, finds the gaps, and recommends a personalized curriculum of AI skills
              courses and credentials to close them. Workforce boards running WIOA programs, outplacement and staffing firms, training providers and
              employers use NextChapter for workforce development, career transition and placement, with outcome reporting for funders and leadership.
            </p>
          </div>
        </section>

        {/* Who we serve */}
        <section>
          <div className="mx-auto max-w-6xl px-6 py-16">
            <p className={EYEBROW}>Who we serve</p>
            <h2 className={H2}>People in transition, and the organizations behind them</h2>
            <div className="mt-8 grid gap-5 md:grid-cols-2">
              <div className="rounded-xl border border-orange/40 bg-orange/5 p-6">
                <h3 className="text-lg font-semibold text-navy">For people in transition</h3>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-foreground/85">
                  {CANDIDATES.map((c) => <li key={c}>{c}</li>)}
                </ul>
                <p className="mt-4 text-sm text-muted-foreground">
                  Joining is free, always.{' '}
                  <Link prefetch={false} href="/how-it-works" className="font-medium text-brand underline underline-offset-4">How it works</Link>
                </p>
              </div>
              <div className="rounded-xl border border-brand/20 bg-brand/5 p-6">
                <h3 className="text-lg font-semibold text-navy">For organizations</h3>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-foreground/85">
                  {ORGANIZATIONS.map((o) => (
                    <li key={o.label}><Link prefetch={false} href={o.href} className="hover:text-brand hover:underline">{o.label}</Link></li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Founder */}
        <section className="bg-off-white" aria-labelledby="founder">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <p className={EYEBROW}>Founder</p>
            <div className="mt-6 grid gap-8 md:grid-cols-[260px_minmax(0,1fr)]">
              <div className="max-w-[260px]">
                {hasPhoto ? (
                  <Image
                    src={PHOTO_PATH}
                    alt="Justin Kulla"
                    width={520}
                    height={520}
                    sizes="260px"
                    className="aspect-square w-full rounded-2xl object-cover"
                  />
                ) : (
                  <div className="grid aspect-square w-full place-items-center rounded-2xl bg-navy text-5xl font-bold tracking-tight text-white" aria-hidden="true">
                    JK
                  </div>
                )}
              </div>
              <div className="min-w-0">
                {/* Deep-link target used by the White Collar Employment Report author box. */}
                <span id="justin-kulla" className="block scroll-mt-24" aria-hidden="true" />
                <h2 id="founder" className="text-2xl font-bold tracking-tight text-navy">Justin Kulla</h2>
                <p className="mt-1 text-sm text-muted-foreground">Founder &amp; CEO, NextChapter</p>
                <TrackedLink
                  href={FOUNDER_LINKEDIN_URL}
                  event="founder_linkedin_clicked"
                  properties={{ page: 'about' }}
                  className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"
                >
                  <LinkedInIcon /> Justin on LinkedIn
                </TrackedLink>

                <div className="mt-6 max-w-2xl space-y-4 text-base leading-relaxed text-foreground/85">
                  <p>Justin is a serial founder who has spent nearly 20 years as an investor, founder and operator in education technology.</p>
                  <p>
                    He founded BusinessBlocks, a venture-backed education company for small businesses, and led it as CEO
                    through a successful exit to AmTrust Financial, a Fortune 500 company. At AmTrust he became SVP and Head of
                    Global M&amp;A and Venture Investments.
                  </p>
                  <p>
                    He is a Partner at TZP Group, where he leads impact and education investments. He was a founding
                    member of Weld North, where he invested in Imagine Learning, The Learning House and Performance
                    Matters, and served as CTO of Edgenuity. He started his career in technology at Credit Suisse and
                    Google.
                  </p>
                  <p>
                    He holds an MBA from MIT, a Master of Public Administration from Harvard and a master’s in
                    Information Systems Management from Carnegie Mellon, and is a lecturer at Stanford and MIT.
                  </p>
                </div>

              </div>
            </div>
          </div>
        </section>

        {/* Follow */}
        <section>
          <div className="mx-auto max-w-6xl px-6 py-12">
            <div className="flex flex-col gap-4 rounded-xl border border-light-gray p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-navy">Follow NextChapter</p>
                <p className="text-sm text-muted-foreground">Product news and hiring-market updates.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <TrackedLink
                  href={COMPANY_LINKEDIN_URL}
                  event="company_linkedin_clicked"
                  properties={{ page: 'about', placement: 'follow' }}
                  className="inline-flex items-center gap-2 rounded-lg border border-light-gray px-4 py-2 text-sm font-semibold text-navy hover:bg-off-white"
                >
                  <LinkedInIcon /> NextChapter on LinkedIn
                </TrackedLink>
                <TrackedLink
                  href={COMPANY_X_URL}
                  event="company_social_clicked"
                  properties={{ network: 'x', page: 'about', placement: 'follow' }}
                  ariaLabel="NextChapter on X"
                  className="inline-flex items-center rounded-lg border border-light-gray px-4 py-2 text-sm font-semibold text-navy hover:bg-off-white"
                >
                  NextChapter on X
                </TrackedLink>
                <TrackedLink
                  href="/contact"
                  event="about_cta_clicked"
                  properties={{ cta: 'follow_contact' }}
                  className="inline-flex items-center rounded-lg border border-light-gray px-4 py-2 text-sm font-semibold text-navy hover:bg-off-white"
                >
                  Contact us
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <section id="contact" className="scroll-mt-6 bg-off-white px-6 py-16">
          <div className="mx-auto max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-navy">Get in touch</h2>
            <p className="mt-2 text-muted-foreground">Send a note and it comes straight to us.</p>
            <div className="mt-6 rounded-xl border border-light-gray bg-white p-6 shadow-sm">
              <AboutContactForm />
            </div>
          </div>
        </section>
      </main>

      <PublicSiteFooter page="about" cta={false} />
    </div>
  )
}
