import { TrackedLink } from '@/components/marketing/TrackedLink'
import { FRACTIONAL_PLATFORMS } from '@/lib/fractional/platforms'
import { PROFESSIONS, type Profession } from '@/lib/fractional/professions'
import { LIST_PATH, forProfession, ordered, payLabel, platformPath, professionPath } from '@/lib/fractional/rank'
import { KIND_LABEL } from '@/lib/fractional/types'

// A short list of the best-rated fractional-work platforms for a profession (or for everyone), for pages that are about
// something else: an industry, a job type. Links to the platform pages and the full ranking. Curated data, no database.

const LINK = 'text-brand underline underline-offset-4'

export function FractionalPlatformsBlock({ professions, placement, n = 5 }: { professions: Profession[]; placement: string; n?: number }) {
  const seen = new Set<string>()
  const pool = professions.length ? professions.flatMap(forProfession).filter((p) => !seen.has(p.slug) && seen.add(p.slug)) : FRACTIONAL_PLATFORMS
  const list = ordered(pool, 'rated').slice(0, n)
  if (!list.length) return null
  const main = professions[0]
  return (
    <div>
      <ol className="space-y-2 text-sm">
        {list.map((p, i) => (
          <li key={p.slug} className="flex flex-wrap items-baseline gap-x-2">
            <span className="tabular-nums text-muted-foreground">{i + 1}.</span>
            <TrackedLink prefetch={false} href={platformPath(p.slug)} event="fractional_link_clicked" properties={{ kind: 'block_to_platform', platform: p.slug, profession: main ?? null, placement }} className="font-semibold text-navy hover:underline">{p.name}</TrackedLink>
            <span className="text-muted-foreground">{KIND_LABEL[p.kind]} · {payLabel(p)}{p.rating ? ` · ${p.rating.stars.toFixed(1)} on Trustpilot` : ''}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm">
        <TrackedLink prefetch={false} href={main ? professionPath(main) : LIST_PATH} event="fractional_link_clicked" properties={{ kind: 'block_to_list', profession: main ?? null, placement }} className={LINK}>
          {main ? `Every fractional work platform for ${PROFESSIONS[main].people}, ranked` : 'Every fractional work platform, ranked by rating and pay'}
        </TrackedLink>
      </p>
    </div>
  )
}
