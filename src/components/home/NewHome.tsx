import { HomeHero } from '@/components/home/HomeHero'
import { HomePillars } from '@/components/home/HomePillars'
import { HomeScoreSample } from '@/components/home/HomeScoreSample'
import { HomeClosing } from '@/components/home/HomeClosing'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { RefreshPage } from '@/components/marketing/refresh/parts'
import { H2, TEXT_LINK } from '@/components/marketing/refresh/styles'

// The homepage (owner, 2026-12-30): say plainly what we do, show it, and ask for one thing. Hero, a sample score, the five things a
// member gets with a screen for each, a row for everyone who is not job hunting, and the same ask again at the end.

const AUDIENCES = [
  { label: 'Employers', href: '/employers' },
  { label: 'Recruiters', href: '/recruiters' },
  { label: 'Coaches', href: '/coaches' },
  { label: 'Colleges', href: '/higher-education' },
  { label: 'Government and workforce', href: '/government-workforce' },
  { label: 'Non-profits', href: '/nonprofits' },
]

export function NewHome() {
  return (
    <RefreshPage>
      <HomeHero />
      <HomeScoreSample />
      <HomePillars />
      <section aria-labelledby="home-orgs-heading" className="py-14">
        <div className="mx-auto max-w-4xl px-6 text-center">
          <h2 id="home-orgs-heading" className={H2}>Not job hunting?</h2>
          <p className="mt-3 text-lg text-muted-foreground">NextChapter also works with the organizations that help people get back to work.</p>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-2">
            {AUDIENCES.map((a) => (
              <li key={a.href}>
                <TrackedLink prefetch={false} href={a.href} event="refresh_page_link_clicked" properties={{ page: 'home', href: a.href }} className={TEXT_LINK}>{a.label}</TrackedLink>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <HomeClosing />
    </RefreshPage>
  )
}
