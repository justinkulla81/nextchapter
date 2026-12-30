import { StructuredData } from '@/components/StructuredData'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import type { BuyerPageContent } from '@/lib/marketing/chamber-edo-pages'
import { PORTALS } from '@/lib/marketing/portals'
import { OrgAction, ProductPicture } from './refresh/OrgPage'
import { ClosingBand, RefreshHero, RefreshPage, RefreshSection, Three } from './refresh/parts'

/** The economic development and chambers page in the 2027 look: one action, "See the demo", in the hero and again at the end. */
export function BuyerPageView({ c }: { c: BuyerPageContent }) {
  return (
    <RefreshPage org={{ loginHref: PORTALS.workforce.loginHref }}>
      <StructuredData data={breadcrumbJsonLd([{ name: 'For organizations', path: '/for-organizations' }, { name: c.crumb, path: c.path }])} />
      <RefreshHero title={c.h1} lead={c.lead} action={<OrgAction page={c.key} link={c.demo} location="hero" />} note={c.note} picture={<ProductPicture picture={c.picture} note={c.pictureNote} />} />
      {c.sections.map((s, i) => (
        <RefreshSection key={s.id} id={s.id} title={s.title} tint={i % 2 === 0}>
          <Three items={s.items} page={c.key} />
          {s.note && <p className="mx-auto mt-8 max-w-3xl text-center text-base text-ink">{s.note}</p>}
        </RefreshSection>
      ))}
      <ClosingBand title={c.closing.title} lead={c.closing.lead} action={<OrgAction page={c.key} link={c.demo} location="closing" />} />
    </RefreshPage>
  )
}
