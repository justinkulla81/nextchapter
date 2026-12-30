import Image from 'next/image'
import { AssessmentCtaLabel } from '@/components/ab/AssessmentCtaLabel'
import { RefreshHero, RefreshPage, RefreshSection, Three } from '@/components/marketing/refresh/parts'
import { H2, PILL, TEXT_LINK } from '@/components/marketing/refresh/styles'
import { AboutContactForm } from '@/components/marketing/SearchQuestionForm'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { COMPANY_LINKEDIN_URL, COMPANY_X_URL, FOUNDER_LINKEDIN_URL } from '@/lib/contact/constants'
import { MARKET_REALITY_START_HREF } from '@/lib/onboarding/resume-rule'
import { START_LABEL } from '@/lib/onboarding/start-label'
import { POSITIONING } from '@/lib/seo/facts'

// /about in the 2027 look (owner, 2026-12-30): why we exist, who we work with, what we publish, who runs it and how to reach us. What the
// product does is on the home page and How it works. The mission and vision are the owner's words (CLAUDE.md): never reword, shorten or
// extend them. The founder's facts match /press and /authors/justin-kulla.

const WHO = [
  { title: 'People looking for work', body: 'Laid off, out of work for months, returning after leave or changing careers. Joining is free for Members, always.', link: { label: 'See how it works', href: '/how-it-works' } },
  { title: 'Employers and recruiters', body: 'Companies and recruiters with jobs to fill, and employers who want to help the people they let go find their next job.', link: { label: 'See outplacement', href: '/outplacement' } },
  { title: 'Government, colleges and non-profits', body: 'Workforce boards, career offices and training programs that help people get back to work.', link: { label: 'See all organizations', href: '/for-organizations' } },
]

const PUBLISHED = [
  { title: 'White Collar Employment Report', body: 'A monthly report on professional jobs: who is hiring, who is cutting and what is changing.', link: { label: 'Read the latest report', href: '/reports/latest' } },
  { title: 'Layoff tracker', body: 'Layoff notices filed with the states, and layoffs in the news, by state and company.', link: { label: 'See recent layoffs', href: '/layoffs' } },
  { title: 'Salaries', body: 'What employers say they will pay, by job title, from their own postings.', link: { label: 'Look up a job title', href: '/salaries' } },
]

const FOUNDER_FACTS = [
  { when: 'Founder', what: 'Started BusinessBlocks, a venture-backed education company for small businesses, and led it as CEO through its exit to AmTrust Financial, a Fortune 500 company.' },
  { when: 'Operator', what: 'SVP and Head of Global M&A and Venture Investments at AmTrust, and CTO of Edgenuity. Started in technology at Credit Suisse and Google.' },
  { when: 'Investor', what: 'Partner at TZP Group, leading impact and education investments. Founding member of Weld North, where he invested in Imagine Learning, The Learning House and Performance Matters.' },
  { when: 'Education', what: 'MBA from MIT, Master of Public Administration from Harvard and a master’s in Information Systems Management from Carnegie Mellon. Lecturer at Stanford and MIT.' },
]

const FOLLOW = 'inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4'

export function AboutPage() {
  return (
    <RefreshPage>
      <RefreshHero
        title="Our mission is to ensure every person knows the dignity of work."
        lead={`NextChapter is ${POSITIONING} for white-collar workers: the structure, support, jobs, learning and resources to get back to work faster, all in one place.`}
        action={
          <>
            <TrackedLink href={MARKET_REALITY_START_HREF} event="about_cta_clicked" properties={{ cta: 'hero_start', audience: 'candidate' }} className={PILL}>
              <AssessmentCtaLabel>{START_LABEL}</AssessmentCtaLabel>
            </TrackedLink>
            <TrackedLink href="#contact" event="about_cta_clicked" properties={{ cta: 'hero_contact' }} className={TEXT_LINK}>Contact us</TrackedLink>
          </>
        }
        picture={
          <figure className="mx-auto w-full max-w-md">
            <Image src="/images/team/justin-kulla.jpg" alt="Justin Kulla, founder and CEO of NextChapter" width={780} height={780} priority sizes="(min-width: 1024px) 448px, 100vw" className="aspect-square w-full rounded-3xl object-cover" />
            <figcaption className="mt-4 text-center text-base text-muted-foreground"><span className="font-semibold text-ink">Justin Kulla</span>, Founder &amp; CEO</figcaption>
          </figure>
        }
      />
      <section aria-labelledby="vision" className="bg-off-white py-16">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 id="vision" className="text-base font-semibold text-brand">Our vision</h2>
          <p className="mt-4 font-display text-2xl leading-snug text-ink sm:text-3xl sm:leading-snug">
            Jobs sustain people, communities and economies. But work is changing faster than anyone can keep up with alone. We envision a job
            market where communities come together, so every person has the support, resources and opportunities to take their next step.
          </p>
        </div>
      </section>
      <RefreshSection title="Who we work with">
        <Three items={WHO} page="about" />
      </RefreshSection>
      <RefreshSection title="What we publish, free to read" tint>
        <Three items={PUBLISHED} page="about" />
      </RefreshSection>
      {/* #justin-kulla is linked from outside: keep it on this section. */}
      <section id="justin-kulla" aria-labelledby="founder" className="scroll-mt-6 py-16">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 lg:grid-cols-[1fr_1.5fr] lg:gap-14 [&>*]:min-w-0">
          <div>
            <h2 id="founder" className={H2}>Who runs NextChapter</h2>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              Justin Kulla has spent nearly 20 years as an investor, founder and operator in education technology. NextChapter is an education and
              workforce technology company.
            </p>
            <TrackedLink href={FOUNDER_LINKEDIN_URL} event="founder_linkedin_clicked" properties={{ page: 'about' }} className={`mt-2 ${TEXT_LINK}`}>Justin on LinkedIn</TrackedLink>
          </div>
          <dl className="space-y-6">
            {FOUNDER_FACTS.map((f) => (
              <div key={f.when} className="grid gap-1 sm:grid-cols-[7rem_1fr]">
                <dt className="text-base font-semibold text-brand">{f.when}</dt>
                <dd className="text-base leading-relaxed text-ink">{f.what}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section id="contact" aria-labelledby="contact-heading" className="scroll-mt-6 bg-navy py-16 text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 lg:grid-cols-[1fr_1.3fr] [&>*]:min-w-0">
          <div>
            <h2 id="contact-heading" className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Get in touch</h2>
            <p className="mt-3 text-lg text-white/85">Send a note and it comes straight to us.</p>
            <p className="mt-6 flex flex-wrap gap-x-6">
              <TrackedLink href={COMPANY_LINKEDIN_URL} event="company_linkedin_clicked" properties={{ page: 'about', placement: 'follow' }} className={FOLLOW}>NextChapter on LinkedIn</TrackedLink>
              <TrackedLink href={COMPANY_X_URL} event="company_social_clicked" properties={{ network: 'x', page: 'about', placement: 'follow' }} className={FOLLOW}>NextChapter on X</TrackedLink>
            </p>
          </div>
          <div className="rounded-2xl bg-white p-6 sm:p-8"><AboutContactForm /></div>
        </div>
      </section>
    </RefreshPage>
  )
}
