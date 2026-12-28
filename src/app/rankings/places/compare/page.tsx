import type { Metadata } from 'next'
import Link from 'next/link'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { RANKINGS_HERO } from '@/lib/rankings/art'
import { PLACES_PATH } from '@/lib/rankings/place-lists'
import { COMPARE_PATH, metroCity } from '@/lib/places/compare-cities'
import { publishedPairs } from '@/lib/places/compare-cities-data'
import { titleMeta } from '@/lib/seo/title'

// The city comparisons we publish (COMPARE_PAIRS). Bundled data only: no database read.

export const dynamic = 'force-dynamic'

const TITLE = 'Compare cities: cost of living, pay after housing and jobs'
const DESCRIPTION = 'Two metro areas side by side on what things cost, the pay left after a year of housing, open jobs, layoffs, commutes and unemployment, with every source named.'

export const metadata: Metadata = { title: titleMeta(TITLE), description: DESCRIPTION, alternates: { canonical: COMPARE_PATH } }

export default async function CompareIndexPage() {
  const pairs = await publishedPairs()
  const groups = new Map<string, typeof pairs>()
  for (const p of pairs) groups.set(p.a.cbsa, [...(groups.get(p.a.cbsa) ?? []), p])
  const trail = [{ name: 'Rankings', path: '/rankings' }, { name: 'Places', path: PLACES_PATH }, { name: 'Compare cities', path: COMPARE_PATH }]
  return (
    <SeoPage look="scene" calm hero={RANKINGS_HERO} trail={trail} h1="Compare cities" lede={DESCRIPTION}>
      {[...groups.values()].map((list) => {
        const a = metroCity(list[0].a.name).city
        return (
          <section key={list[0].a.cbsa} aria-labelledby={`from-${list[0].a.cbsa}`}>
            <h2 id={`from-${list[0].a.cbsa}`} className={H2}>{a} against other cities</h2>
            <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              {list.map((p) => (
                <li key={p.slug}>
                  <Link prefetch={false} href={`${COMPARE_PATH}/${p.slug}`} className={LINK}>{a} vs {metroCity(p.b.name).city}</Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </SeoPage>
  )
}
