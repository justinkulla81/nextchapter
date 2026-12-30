import type { Metadata } from 'next'
import Image from 'next/image'
import { StructuredData } from '@/components/StructuredData'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { OrgAction } from '@/components/marketing/refresh/OrgPage'
import { RefreshHero, RefreshPage, RefreshSection } from '@/components/marketing/refresh/parts'
import { ShortContactForm } from '@/components/marketing/refresh/ShortContactForm'
import { TEXT_LINK } from '@/components/marketing/refresh/styles'
import { HUB_COPY, HUB_GROUPS, HUB_PATH, HUB_SEO } from '@/lib/marketing/portal-pages/hub'
import { PORTAL_LIST } from '@/lib/marketing/portals'
import { hubJsonLd, portalMetadata } from '@/lib/marketing/portal-seo'

export const metadata: Metadata = portalMetadata(HUB_SEO)

const PAGE = 'for_organizations'

export default function ForOrganizationsPage() {
  return (
    <RefreshPage org={{ loginHref: '#log-in' }}>
      <StructuredData
        data={hubJsonLd({
          path: HUB_PATH,
          name: HUB_SEO.title,
          description: HUB_COPY.jsonLdDescription,
          items: PORTAL_LIST.map((p) => ({ name: p.name, path: p.route })),
          trail: HUB_COPY.trail,
        })}
      />
      <RefreshHero
        title={HUB_COPY.headline}
        lead={HUB_COPY.lead}
        action={<OrgAction page={PAGE} link={HUB_COPY.primary} location="hero" />}
        picture={<Image src="/marketing/sarah-conference-room.webp" alt="" width={800} height={800} priority sizes="(min-width: 1024px) 540px, 100vw" className="mx-auto aspect-[4/3] w-full max-w-xl rounded-2xl object-cover object-top" />}
      />
      <RefreshSection id="portals" title={HUB_COPY.groupsTitle} tint>
        <div className="grid gap-10 md:grid-cols-3">
          {HUB_GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="border-b border-border pb-3 text-lg font-semibold text-ink">{g.title}</h3>
              <ul className="mt-4 space-y-5">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <TrackedLink href={l.href} event="portal_hub_card_clicked" properties={{ page: PAGE, portal: l.href.slice(1), cta: 'see_page' }} className={TEXT_LINK}>{l.label}</TrackedLink>
                    <p className="text-base leading-relaxed text-muted-foreground">{l.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </RefreshSection>
      <RefreshSection id="log-in" title={HUB_COPY.loginTitle}>
        <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1">
          {PORTAL_LIST.map((p) => (
            <li key={p.key}>
              <TrackedLink href={p.loginHref} event="portal_hub_card_clicked" properties={{ page: PAGE, portal: p.key, cta: 'log_in' }} className={TEXT_LINK}>{p.name}</TrackedLink>
            </li>
          ))}
        </ul>
      </RefreshSection>
      <section id="contact" className="relative scroll-mt-6 bg-navy py-16 text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{HUB_COPY.contactTitle}</h2>
            <p className="mt-3 text-lg text-white/85">{HUB_COPY.contactLead}</p>
          </div>
          <ShortContactForm {...HUB_COPY.form} question />
        </div>
      </section>
    </RefreshPage>
  )
}
