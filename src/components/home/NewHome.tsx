import { BROWSE_LINKS } from '@/lib/seo/browse-links'
import Link from 'next/link'
import { SiteNav } from '@/components/marketing/PublicSiteChrome'
import { HomeHero } from '@/components/home/HomeHero'
import { HomePillars } from '@/components/home/HomePillars'
import { HomeTryIt } from '@/components/home/HomeTryIt'
import { HomeRankings } from '@/components/home/HomeRankings'
import { AiJobsStat } from '@/components/marketing/AiJobsStat'
import { AiExposureSection } from '@/components/marketing/AiExposureSection'
import { Suspense, type ReactNode } from 'react'

// The homepage (owner, 2026-12-30): say plainly what we do, show it, and keep one orange button on the first screen. Hero, the
// five things a member gets with a screen for each, the video, a way to start without an account, then live data and a row for
// everyone who is not job hunting.

const AUDIENCES = [
  { label: 'Employers', href: '/employers' },
  { label: 'Recruiters', href: '/recruiters' },
  { label: 'Coaches', href: '/coaches' },
  { label: 'Colleges', href: '/higher-education' },
  { label: 'Non-profits', href: '/nonprofits' },
  { label: 'Government and workforce', href: '/government-workforce' },
]

const FOOTER_LINKS = [
  { label: 'About', href: '/about' },
  { label: 'News', href: '/news' },
  { label: 'Funding', href: '/funding' },
  { label: 'Resources', href: '/resources' },
  { label: 'FAQ', href: '/faq' },
  { label: 'Plans', href: '/pricing' },
  { label: 'Security', href: '/security' },
  { label: 'Contact', href: '/contact' },
  { label: 'Privacy', href: '/privacy-policy' },
  { label: 'Terms', href: '/terms' },
]

// Keyword-owning pages (docs/seo/keyword-map.md), linked from the footer so the homepage passes its weight to each topic.
const TOPIC_LINKS = [
  { label: 'Laid off', href: '/start/laid-off' },
  { label: 'Layoff tracker', href: '/layoffs' },
  { label: 'Unemployment benefits', href: '/unemployment-benefits' },
  { label: 'Severance', href: '/topics/severance' },
  { label: 'Job search', href: '/jobs' },
  { label: 'Job search strategy', href: '/topics/job-search-strategy' },
  { label: 'Resume tips', href: '/topics/resume-tips' },
  { label: 'Career change', href: '/start/career-change' },
  { label: 'Career pivot', href: '/topics/career-pivot' },
  { label: 'Career exploration', href: '/topics/career-exploration' },
  { label: 'Career coach', href: '/coaching' },
  { label: 'Executive recruiters', href: '/topics/executive-recruiters' },
  { label: 'Reverse recruiter', href: '/topics/reverse-recruiter' },
  { label: 'Outplacement', href: '/outplacement' },
  { label: 'Severance calculator', href: '/tools/severance-calculator' },
  { label: 'Local job markets', href: '/places' },
  { label: 'Glossary', href: '/glossary' },
  ...BROWSE_LINKS.filter((l) => !['/places', '/layoffs', '/tools'].includes(l.href)),
]

export function NewHome({ fresh = null }: { fresh?: ReactNode } = {}) {
  return (
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      <header>
        {/* The hero has the page's one orange button, so the menu's button is an outline here. */}
        <SiteNav quietCta />
      </header>

      <HomeHero />

      <HomePillars />

      <section className="mx-auto max-w-3xl px-6 py-16 text-center" aria-label="How it works, in a video">
        <h2 className="mb-6 font-display text-3xl font-semibold tracking-tight text-balance text-ink">See how it works</h2>
        <div className="mx-auto aspect-video w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-ink shadow-lg">
          <video
            controls
            // "none": "metadata" still pulled ~360 KB on load, delaying the hero text (LCP) on
            // mobile. The video loads when played, so the poster is what shows until then. The
            // 16:9 frame matches the file (1920x1080); the square photo is cropped to it around her face.
            preload="none"
            poster="/marketing/vic-conference-room.webp"
            className="size-full object-cover object-[center_35%]"
            src="https://uvoulytrsrxasqzutlmq.supabase.co/storage/v1/object/public/site-media/homepage-explainer.mp4"
          >
            Your browser doesn&apos;t support embedded video.
          </video>
        </div>
      </section>

      <HomeTryIt />

      {/* The two AI sections carry bottom padding only. */}
      <div className="pt-16">
        <Suspense fallback={null}>
          <AiJobsStat />
        </Suspense>
        <Suspense fallback={null}>
          <AiExposureSection page="home" />
        </Suspense>
      </div>

      <HomeRankings />

      <section className="bg-white pb-10" aria-label="For organizations">
        <p className="mx-auto max-w-3xl px-6 text-center text-base text-muted-foreground">
          Not job hunting? NextChapter is also for{' '}
          {AUDIENCES.map((a, i) => (
            <span key={a.href}>
              <Link prefetch={false} href={a.href} className="font-medium text-brand underline underline-offset-4">
                {a.label}
              </Link>
              {i < AUDIENCES.length - 2 ? ', ' : i === AUDIENCES.length - 2 ? ' and ' : '.'}
            </span>
          ))}{' '}
          <Link href="/for-organizations" className="font-semibold text-ink underline underline-offset-4">
            See all
          </Link>
        </p>
      </section>

      <footer className="bg-ink text-white">
        <div className="mx-auto max-w-4xl px-6 py-10 text-center">
          {fresh}
          <nav aria-label="Topics" className="mt-12 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/80">
            {TOPIC_LINKS.map((l) => (
              <Link prefetch={false} key={l.href} href={l.href} className="underline-offset-4 hover:text-white hover:underline">
                {l.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Footer" className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-white/80">
            {FOOTER_LINKS.map((l) => (
              <Link prefetch={false} key={l.href} href={l.href} className="underline-offset-4 hover:text-white hover:underline">
                {l.label}
              </Link>
            ))}
          </nav>
          <p className="mt-4 text-xs text-white/60">© {new Date().getFullYear()} NextChapter. Free to join, always.</p>
        </div>
      </footer>
    </div>
  )
}
