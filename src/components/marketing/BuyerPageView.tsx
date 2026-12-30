import { StructuredData } from '@/components/StructuredData'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { ONE_ORGANIZATION_LINE, type BuyerPageContent } from '@/lib/marketing/chamber-edo-pages'
import { PORTALS } from '@/lib/marketing/portals'
import { OrgAction, ProductPicture } from './refresh/OrgPage'
import { ClosingBand, RefreshHero, RefreshPage, RefreshSection, Three } from './refresh/parts'
import { TEXT_LINK } from './refresh/styles'

/** The chamber and economic development pages in the 2027 look: one action, "See the demo", in the hero and again at the end. */
export function BuyerPageView({ c }: { c: BuyerPageContent }) {
  return (
    <RefreshPage org={{ loginHref: PORTALS.workforce.loginHref }}>
      <StructuredData data={breadcrumbJsonLd([{ name: 'For organizations', path: '/for-organizations' }, { name: c.crumb, path: c.path }])} />
      <RefreshHero title={c.h1} lead={c.lead} action={<OrgAction page={c.key} link={c.demo} location="hero" />} note={c.note} picture={<ProductPicture picture={c.picture} note={c.pictureNote} />} />
      {c.sections.map((s, i) => (
        <RefreshSection key={s.id} id={s.id} title={s.title} tint={i % 2 === 0}><Three items={s.items} numbered={s.title === 'How it works'} page={c.key} /></RefreshSection>
      ))}
      <p className="mx-auto max-w-3xl px-6 py-10 text-center text-base text-ink">
        {ONE_ORGANIZATION_LINE}{' '}
        <TrackedLink href={c.other.href} event="buyer_page_link_clicked" properties={{ from: c.key, to: c.other.href }} className={TEXT_LINK}>{c.other.label}</TrackedLink>
      </p>
      <ClosingBand title={c.closing.title} lead={c.closing.lead} action={<OrgAction page={c.key} link={c.demo} location="closing" />} />
    </RefreshPage>
  )
}
