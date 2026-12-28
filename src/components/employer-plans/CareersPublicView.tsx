import { MapPin } from 'lucide-react'
import { readableTextOn } from '@/lib/higher-ed/branding'
import { InstitutionMark } from '@/components/higher-ed/InstitutionMark'
import { NextStepBox } from '@/components/capture/NextStepBox'
import { DEFAULT_BRAND_COLOR } from '@/lib/employer/pro-tools-rules'
import type { CareersJob } from '@/lib/employer/pro-tools-types'
import { TrackedLink } from './ProTools'

// A member company's careers page on its organization's site (src/app/i/[slug]/members/[company]/page.tsx), and its dev preview.

export interface CareersPublicProps {
  slug: string
  orgName: string
  instName: string
  instLogoUrl: string | null
  isDemo: boolean
  brandColor: string | null
  intro: string | null
  company: { id: string; name: string; industry: string | null; city: string | null; state: string | null; logoUrl: string | null; about: string | null; website: string | null }
  jobs: CareersJob[]
}

export function CareersPublicView(p: CareersPublicProps) {
  const org = p.orgName
  const brand = p.brandColor ?? DEFAULT_BRAND_COLOR
  const c = p.company
  const intro = p.intro ?? c.about
  return (
    <div className="min-h-screen bg-background" style={{ ['--primary' as string]: brand, ['--primary-foreground' as string]: readableTextOn(brand) }}>
      {p.isDemo && (
        <div role="note" className="bg-warn/25 px-4 py-2 text-center text-sm font-medium text-foreground">
          Demo. Everything here is sample data.
        </div>
      )}
      <header className="px-4 py-10" style={{ background: brand, color: readableTextOn(brand) }}>
        <div className="mx-auto flex max-w-4xl items-center gap-4">
          {c.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.logoUrl} alt={`${c.name} logo`} className="size-16 rounded-lg bg-white object-contain p-1" />
          ) : null}
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Careers at {c.name}</h1>
            <p className="text-sm opacity-90">
              {[c.industry, [c.city, c.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
              {c.industry || c.city ? ' · ' : ''}A member of {org}
            </p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-8 px-4 py-10">
        {intro && <p className="max-w-2xl whitespace-pre-line text-lg">{intro}</p>}
        <section aria-labelledby="open-jobs" className="space-y-3">
          <h2 id="open-jobs" className="text-xl font-semibold">
            Open jobs
          </h2>
          {p.jobs.length === 0 ? (
            <p className="text-muted-foreground">No open jobs listed here right now.{c.website ? ' See the company’s own site for more.' : ''}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {p.jobs.map((j) => (
                <li key={j.id} className="px-4 py-3">
                  <TrackedLink href={j.href} sameTab={!j.external} event="careers_page_job_clicked" params={{ slug: p.slug, memberCompanyId: c.id, postingId: j.id, external: j.external }} className="font-medium text-primary hover:underline">
                    {j.title}
                  </TrackedLink>
                  {j.location && (
                    <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                      <MapPin className="size-3" aria-hidden="true" />
                      {j.location}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <NextStepBox audience="seeker" slug={`careers_${p.slug}`} />
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <InstitutionMark name={p.instName} logoUrl={p.instLogoUrl} />
          <span>{org} · Powered by NextChapter</span>
        </div>
      </main>
    </div>
  )
}
