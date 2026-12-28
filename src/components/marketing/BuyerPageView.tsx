import { NextStepBox } from '@/components/capture/NextStepBox'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { H2, LINK, SeoPage } from '@/components/seo/SeoPage'
import { ONE_ORGANIZATION_LINE, type BuyerPageContent } from '@/lib/marketing/chamber-edo-pages'

/**
 * The chamber and economic development buyer pages. SeoPage gives them the public header and footer (footer band off), and the
 * page's one ask is the navy box at the top, "See the demo" (NextStepBox fires `pull_cta_clicked` with this page's slug and
 * `copy: 'See the demo'`). Everything below is content: three sections and the link to the other page.
 */
export function BuyerPageView({ c }: { c: BuyerPageContent }) {
  const slug = c.path.slice(1)
  return (
    <SeoPage
      look="audience"
      boxFirst
      trail={[{ name: 'For organizations', path: '/for-organizations' }, { name: c.crumb, path: c.path }]}
      h1={c.h1}
      lede={c.lede}
      box={<NextStepBox audience="org" slug={slug} copy={c.box} />}
    >
      {c.sections.map((s) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="mt-12 scroll-mt-6">
          <h2 id={`${s.id}-h`} className={H2}>{s.title}</h2>
          {s.intro && <p className="mt-2 max-w-3xl text-base text-muted-foreground">{s.intro}</p>}
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {s.points.map((p) => (
              <li key={p.title} className="rounded-2xl border border-border bg-white p-5">
                <h3 className="text-base font-semibold text-navy">{p.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section aria-label="Both sides" className="mt-12 rounded-2xl bg-white p-5 sm:p-6">
        <p className="text-base font-semibold text-navy">{ONE_ORGANIZATION_LINE}</p>
        <p className="mt-2 text-sm">
          <TrackedLink href={c.other.href} event="buyer_page_link_clicked" properties={{ from: c.key, to: c.other.href }} className={LINK}>
            {c.other.label} →
          </TrackedLink>
        </p>
      </section>
    </SeoPage>
  )
}
