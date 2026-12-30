import Image from 'next/image'
import type { ReactNode } from 'react'
import { StructuredData } from '@/components/StructuredData'
import { ClaimDirectoryFinder } from '@/components/marketing/ClaimDirectoryFinder'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import type { OrgPageContent, PortalVisual } from '@/lib/marketing/portal-pages/types'
import { plansAcrossPortals, plansForPortal } from '@/lib/marketing/plans'
import { portalJsonLd } from '@/lib/marketing/portal-seo'
import { FOUNDER_LINE } from '@/lib/marketing/founder-line'
import { ShortContactForm } from './ShortContactForm'
import { RefreshHero, RefreshPage, RefreshQuestions, RefreshSection, Three } from './parts'
import { PILL, TEXT_LINK } from './styles'

/** The page's action (and its one text link). The Google Analytics event is the one the ad account imports as a conversion. */
export function OrgAction({ page, link, location, quiet }: { page: string; link: { label: string; href: string }; location: 'hero' | 'closing'; quiet?: boolean }) {
  return (
    <TrackedLink href={link.href} event="audience_cta_clicked" gtagEvent="audience_cta_clicked" properties={{ page, cta: link.label, location, placement: quiet ? 'secondary' : 'primary' }} className={quiet ? TEXT_LINK : PILL}>
      {link.label}
    </TrackedLink>
  )
}

/** A screenshot of the product with one line under it. */
export function ProductPicture({ picture, note }: { picture: PortalVisual; note: string }) {
  return (
    <figure className="mx-auto w-full max-w-xl">
      <div className="overflow-hidden rounded-2xl border border-border shadow-xl">
        <Image src={picture.src} alt={picture.alt} width={picture.width} height={picture.height} priority sizes="(min-width: 1024px) 540px, 100vw" className="w-full" />
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">{note}</figcaption>
    </figure>
  )
}

/**
 * The organization page in the 2027 look (owner, 2026-12-30): one action, a short form, plans on the plans page.
 * `children` is a live section of its own (counts, a list), shown right under the hero.
 */
export function OrgPage({ content: c, children }: { content: OrgPageContent; children?: ReactNode }) {
  const page = c.analyticsKey
  const formIsTheAction = c.primary.href === '#talk'
  const planNames = [...c.plansFor.flatMap((p) => plansForPortal(p)), ...(c.includeBundle ? plansAcrossPortals() : [])].map((x) => x.name)
  const link = (l: { label: string; href: string }, location: string) => (
    <TrackedLink key={l.href} href={l.href} event="portal_cta_clicked" properties={{ page, cta: l.label, location }} className={TEXT_LINK}>{l.label}</TrackedLink>
  )
  return (
    <RefreshPage org={{ loginHref: c.loginHref }}>
      <StructuredData data={portalJsonLd({ ...c.jsonLd, path: c.path, planNames, faq: c.faq })} />
      <RefreshHero
        title={c.headline}
        lead={c.lead}
        action={<><OrgAction page={page} link={c.primary} location="hero" />{c.secondary && <OrgAction page={page} link={c.secondary} location="hero" quiet />}</>}
        note={c.note}
        picture={<ProductPicture picture={c.picture} note={c.pictureNote} />}
      />
      {children}
      <RefreshSection title={c.sides.title} tint><Three items={c.sides.items} page={page} /></RefreshSection>
      {c.more && <RefreshSection title={c.more.title}><Three items={c.more.items} page={page} /></RefreshSection>}
      <RefreshSection id="how-it-works" title="How it works" tint={!!c.more}>
        <Three numbered items={c.steps} page={page} />
        <p className="mt-8 text-center">{link({ label: 'See what each plan includes', href: `/pricing#plans-${c.plansFor[0]}` }, 'plans')}</p>
      </RefreshSection>
      {c.claim && (
        <RefreshSection id="claim" title={c.claim.title} tint={!c.more}>
          <div className="mx-auto max-w-3xl">
            <p className="text-center text-lg text-muted-foreground">{c.claim.lead}</p>
            <ClaimDirectoryFinder path={c.claim.directory.path} noun={c.claim.directory.noun} page={page} />
          </div>
        </RefreshSection>
      )}
      <RefreshSection id="faq" title="Common questions" tint={!c.claim || !!c.more}>
        <RefreshQuestions items={c.faq} />
        {c.footerLinks && <p className="mt-8 flex flex-wrap justify-center gap-x-6">{c.footerLinks.map((l) => link(l, 'more'))}</p>}
      </RefreshSection>
      <section id="talk" className="relative scroll-mt-6 bg-navy py-16 text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{c.closing.title}</h2>
            <p className="mt-3 text-lg text-white/85">{c.closing.lead}</p>
            {!formIsTheAction && <div className="mt-7"><OrgAction page={page} link={c.primary} location="closing" /></div>}
            {c.closing.founderLine && <p className="mt-6 text-sm text-white/75">{FOUNDER_LINE}</p>}
          </div>
          <ShortContactForm {...c.form} question={!formIsTheAction} />
        </div>
      </section>
    </RefreshPage>
  )
}
