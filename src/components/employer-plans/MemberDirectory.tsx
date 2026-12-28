'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { posthog } from '@/lib/posthog/client'
import { directoryIndustries, type DirectoryEntry } from '@/lib/workforce/chamber-rules'

// The organization's public member directory: sponsors first, then A to Z, with an industry filter (buttons for up to three
// industries, a dropdown for more). Each company links to its employer page when it has a published profile.

export function MemberDirectory({ slug, orgName, entries }: { slug: string; orgName: string; entries: DirectoryEntry[] }) {
  const industries = directoryIndustries(entries)
  const [industry, setIndustry] = useState('')
  const pick = (v: string) => {
    setIndustry(v)
    posthog.capture('member_directory_filtered', { slug, industry: v || null })
  }
  const shown = industry ? entries.filter((e) => e.industry?.trim() === industry) : entries
  if (!entries.length) return <p className="text-sm text-muted-foreground">{orgName} has not listed its members yet.</p>
  return (
    <div className="space-y-4">
      {industries.length > 1 &&
        (industries.length <= 3 ? (
          <div role="group" aria-label="Industry" className="flex flex-wrap gap-1">
            {['', ...industries].map((v) => (
              <Button key={v || 'all'} type="button" size="sm" variant={industry === v ? 'secondary' : 'outline'} aria-pressed={industry === v} onClick={() => pick(v)}>
                {v || 'All industries'}
              </Button>
            ))}
          </div>
        ) : (
          <NativeSelect name="industry" aria-label="Industry" placeholder="All industries" defaultValue="" onChange={pick} options={industries.map((v) => ({ value: v, label: v }))} className="max-w-xs" />
        ))}
      <p className="text-sm text-muted-foreground">
        {shown.length.toLocaleString()} {shown.length === 1 ? 'member' : 'members'}
        {industry ? ` in ${industry}` : ''}
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((e) => (
          <li key={e.id} className="flex gap-3 rounded-lg border border-border bg-card p-4">
            {/* The default card is name, industry and open jobs (owner, 2026-12-21): a logo only when the company has one, no empty slot. */}
            {e.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- company-hosted logo
              <img src={e.logoUrl} alt="" className="size-10 shrink-0 rounded object-contain" />
            )}
            <div className="min-w-0 space-y-1">
              <p className="font-medium">
                {e.employerPath ? (
                  <Link href={e.employerPath} onClick={() => posthog.capture('member_directory_company_opened', { slug, companyId: e.id, sponsored: e.sponsored })} className="hover:underline">
                    {e.name}
                  </Link>
                ) : (
                  e.name
                )}
                {e.sponsored && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">Featured member</span>}
              </p>
              {e.industry && <p className="text-xs text-muted-foreground">{e.industry}</p>}
              {typeof e.openJobs === 'number' && e.openJobs > 0 && (
                <p className="text-sm font-medium">
                  {e.openJobs.toLocaleString('en-US')} open {e.openJobs === 1 ? 'job' : 'jobs'}
                </p>
              )}
              {e.careersPath && (
                <Link href={e.careersPath} onClick={() => posthog.capture('member_directory_careers_opened', { slug, companyId: e.id })} className="text-sm font-medium text-primary hover:underline">
                  Jobs and careers
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
