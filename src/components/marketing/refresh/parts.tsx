import Link from 'next/link'
import type { ReactNode } from 'react'
import { SiteNav } from '@/components/marketing/PublicSiteChrome'
import { SiteFooterColumns } from '@/components/marketing/SiteFooterColumns'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { Disclosure } from '@/components/organizations/AudienceShell'
import { H2, TEXT_LINK } from './styles'

// The 2027 look, approved by the owner on 2026-12-30 (home, laid off, outplacement): the site header, one serif headline with a picture
// of the product beside it, one orange action, plain sections, a navy closing band that repeats the same action, and one footer.
// Build a public page from these parts instead of its own header, cards and footer.


// Pages that own a search topic and are not in the footer columns (docs/seo/keyword-map.md). Kept short: the owner approved this row in
// place of the home page's old link lists (2026-12-30).
const TOPIC_LINKS = [
  { label: 'Laid off', href: '/start/laid-off' },
  { label: 'Search jobs', href: '/jobs' },
  { label: 'Severance', href: '/topics/severance' },
  { label: 'Severance calculator', href: '/tools/severance-calculator' },
  { label: 'Résumé check', href: '/tools/resume-check' },
  { label: 'Résumé tips', href: '/topics/resume-tips' },
  { label: 'Job search strategy', href: '/topics/job-search-strategy' },
  { label: 'Career change', href: '/start/career-change' },
  { label: 'Career exploration', href: '/topics/career-exploration' },
  { label: 'Career coaching', href: '/coaching' },
  { label: 'Executive recruiters', href: '/topics/executive-recruiters' },
  { label: 'Leadership roles', href: '/roles' },
]

const LEGAL_LINKS = [
  { label: 'Contact', href: '/contact' },
  { label: 'Security', href: '/security' },
  { label: 'Privacy', href: '/privacy-policy' },
  { label: 'Terms', href: '/terms' },
]

const FOOTER_LINK = 'underline-offset-4 hover:text-white hover:underline'

export function RefreshFooter() {
  return (
    <footer className="bg-ink pt-12 text-white">
      <SiteFooterColumns tone="dark" />
      <div className="mx-auto max-w-6xl px-6">
        <nav aria-label="Topics" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/20 py-6 text-sm text-white/80">
          {TOPIC_LINKS.map((l) => <Link prefetch={false} key={l.href} href={l.href} className={FOOTER_LINK}>{l.label}</Link>)}
        </nav>
        <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/20 py-6 text-sm text-white/80">
          <span>© {new Date().getFullYear()} NextChapter</span>
          {LEGAL_LINKS.map((l) => <Link prefetch={false} key={l.href} href={l.href} className={FOOTER_LINK}>{l.label}</Link>)}
        </div>
      </div>
    </footer>
  )
}

/** `org`: an organization's page. The header drops the job seeker's button and "Log in" goes to that organization's own log in. */
export function RefreshPage({ org, children }: { org?: { loginHref: string }; children: ReactNode }) {
  return (
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      <header>{org ? <SiteNav orgLoginHref={org.loginHref} /> : <SiteNav quietCta />}</header>
      <main>{children}</main>
      <RefreshFooter />
    </div>
  )
}

export function RefreshHero({ title, lead, action, note, picture }: { title: string; lead: string; action: ReactNode; note?: string; picture: ReactNode }) {
  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pt-6 pb-14 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pt-10 lg:pb-20 [&>*]:min-w-0">
      <div className="text-center lg:text-left">
        <h1 className="font-display text-5xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">{title}</h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground lg:mx-0">{lead}</p>
        <div className="mt-8 flex flex-col items-center gap-x-6 gap-y-2 sm:flex-row sm:justify-center lg:justify-start">{action}</div>
        {note && <p className="mt-3 text-sm text-muted-foreground">{note}</p>}
      </div>
      {picture}
    </section>
  )
}

export function RefreshSection({ id, title, tint, children }: { id?: string; title: string; tint?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-6 py-16 ${tint ? 'bg-off-white' : ''}`}>
      <div className="mx-auto max-w-6xl px-6">
        <h2 className={`mx-auto max-w-3xl text-center ${H2}`}>{title}</h2>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  )
}

export interface ThreeItem {
  title: string
  body: string
  link?: { label: string; href: string }
}

export function Three({ items, numbered, page }: { items: ThreeItem[]; numbered?: boolean; page: string }) {
  const List = numbered ? 'ol' : 'ul'
  return (
    <List className="grid gap-8 md:grid-cols-3">
      {items.map((x, i) => (
        <li key={x.title}>
          {numbered && <p aria-hidden className="font-display text-4xl font-semibold text-brand">{i + 1}</p>}
          <h3 className={`text-lg font-semibold text-ink ${numbered ? 'mt-2' : ''}`}>{x.title}</h3>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">{x.body}</p>
          {x.link && (
            <TrackedLink href={x.link.href} event="refresh_page_link_clicked" properties={{ page, href: x.link.href }} className={`mt-1 ${TEXT_LINK}`}>
              {x.link.label}
            </TrackedLink>
          )}
        </li>
      ))}
    </List>
  )
}

export function RefreshQuestions({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {items.map((f) => (
        <Disclosure key={f.q} title={f.q}><p className="text-base leading-relaxed text-muted-foreground">{f.a}</p></Disclosure>
      ))}
    </div>
  )
}

export function ClosingBand({ title, lead, action }: { title: string; lead: string; action: ReactNode }) {
  return (
    <section className="bg-navy py-16 text-center text-white">
      <div className="mx-auto max-w-2xl px-6">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
        <p className="mt-3 text-lg text-white/85">{lead}</p>
        <div className="mt-7">{action}</div>
      </div>
    </section>
  )
}
