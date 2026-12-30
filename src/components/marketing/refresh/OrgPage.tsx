import Image from 'next/image'
import { StructuredData } from '@/components/StructuredData'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import type { PortalPageContent } from '@/components/marketing/PortalMarketingPage'
import { plansForPortal } from '@/lib/marketing/plans'
import { portalJsonLd } from '@/lib/marketing/portal-seo'
import { FOUNDER_LINE } from '@/lib/marketing/founder-line'
import { ShortContactForm } from './ShortContactForm'
import { RefreshHero, RefreshPage, RefreshQuestions, RefreshSection, Three, type ThreeItem } from './parts'
import { PILL, TEXT_LINK } from './styles'

/** What the 2027 organization page needs beyond the shared partner-page definition. */
export interface OrgPageExtras {
  loginHref: string
  /** Under the picture of the product. */
  pictureNote: string
  /** Who gets what: three columns. */
  sides: { title: string; items: ThreeItem[] }
  form: { source: string; request: string; button: string }
}

/** The organization page in the 2027 look (owner, 2026-12-30): one action, a three-field form, plans on the plans page. */
export function OrgPage({ content: c, extras }: { content: PortalPageContent; extras: OrgPageExtras }) {
  const page = c.analyticsKey
  const picture = c.visuals[0]
  const planNames = c.plansFor.flatMap((p) => plansForPortal(p).map((x) => x.name))
  const link = (l: { label: string; href: string }, location: string, className: string) => (
    <TrackedLink key={l.href} href={l.href} event="portal_cta_clicked" properties={{ page, cta: l.label, location }} className={className}>{l.label}</TrackedLink>
  )
  return (
    <RefreshPage org={{ loginHref: extras.loginHref }}>
      <StructuredData data={portalJsonLd({ ...c.jsonLd, path: c.path, planNames, faq: c.faq })} />
      <RefreshHero
        title={c.headline}
        lead={c.subhead}
        action={<>{link(c.primary, 'hero', PILL)}{c.secondary && link(c.secondary, 'hero', TEXT_LINK)}</>}
        note={c.primaryNote}
        picture={
          <figure className="mx-auto w-full max-w-xl">
            <div className="overflow-hidden rounded-2xl border border-border shadow-xl">
              <Image src={picture.src} alt={picture.alt} width={picture.width} height={picture.height} priority sizes="(min-width: 1024px) 540px, 100vw" className="w-full" />
            </div>
            <figcaption className="mt-3 text-center text-xs text-muted-foreground">{extras.pictureNote}</figcaption>
          </figure>
        }
      />
      <RefreshSection title={extras.sides.title} tint><Three items={extras.sides.items} page={page} /></RefreshSection>
      <RefreshSection id="how-it-works" title="How it works">
        <Three numbered items={c.steps} page={page} />
        <p className="mt-8 text-center">{link({ label: 'See what each plan includes', href: `/pricing#plans-${c.plansFor[0]}` }, 'plans', TEXT_LINK)}</p>
      </RefreshSection>
      <RefreshSection id="faq" title="Common questions" tint>
        <RefreshQuestions items={c.faq} />
        {c.footerLinks && <p className="mt-8 flex flex-wrap justify-center gap-x-6">{c.footerLinks.map((l) => link(l, 'more', TEXT_LINK))}</p>}
      </RefreshSection>
      <section id="talk" className="relative scroll-mt-6 bg-navy py-16 text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{c.finalCta.title}</h2>
            {c.finalCta.intro && <p className="mt-3 text-lg text-white/85">{c.finalCta.intro}</p>}
            {c.founderLine && <p className="mt-6 text-sm text-white/75">{FOUNDER_LINE}</p>}
          </div>
          <ShortContactForm {...extras.form} />
        </div>
      </section>
    </RefreshPage>
  )
}
