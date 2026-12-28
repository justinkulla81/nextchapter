'use client'

import { useActionState, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SubmitButton } from '@/components/ui/submit-button'
import { MemberProfileSection } from '@/components/employers/MemberProfileSection'
import { ABOUT_MAX, WHY_MAX, parseBenefits } from '@/lib/workforce/member-profile-rules'
import { saveMemberProfileAction, type ProfileFormState } from '@/app/i/[slug]/(portal)/member-profile-actions'

export interface ProfileFormInitial {
  logoUrl: string | null
  about: string | null
  whyWorkHere: string | null
  benefits: string[]
  considersRelocation: boolean
  published: boolean
}

// The member company's public profile, edited by the company (Your company) or its organization (Member companies). Controlled
// fields, so nothing typed is lost when a save is refused; the preview under the form is the section the employer page shows.
export function MemberProfileForm({
  slug, as, memberCompanyId, companyName, orgName, initial, openRoles,
}: { slug: string; as: 'company' | 'org'; memberCompanyId: string; companyName: string; orgName: string; initial: ProfileFormInitial | null; openRoles: number }) {
  const [state, action] = useActionState<ProfileFormState, FormData>(saveMemberProfileAction.bind(null, slug, as, memberCompanyId), undefined)
  const [about, setAbout] = useState(initial?.about ?? '')
  const [why, setWhy] = useState(initial?.whyWorkHere ?? '')
  const [benefits, setBenefits] = useState((initial?.benefits ?? []).join('\n'))
  const [logoUrl, setLogoUrl] = useState(initial?.logoUrl ?? '')
  const [relocation, setRelocation] = useState(initial?.considersRelocation ?? false)
  const [published, setPublished] = useState(initial?.published ?? false)
  const id = (k: string) => `mp-${memberCompanyId}-${k}`
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={id('about')}>What you do</Label>
          <Textarea id={id('about')} name="about" rows={2} maxLength={ABOUT_MAX + 50} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="We design and build home appliances in Louisville." />
          <p className="text-xs text-muted-foreground">{about.length} of {ABOUT_MAX} characters</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id('why')}>Why work here</Label>
          <Textarea id={id('why')} name="whyWorkHere" rows={3} maxLength={WHY_MAX + 50} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="What people who work here say they value most." />
          <p className="text-xs text-muted-foreground">{why.length} of {WHY_MAX} characters</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id('benefits')}>Benefits, one per line</Label>
          <Textarea id={id('benefits')} name="benefits" rows={4} value={benefits} onChange={(e) => setBenefits(e.target.value)} placeholder={'Health insurance from day one\n401(k) match\nTuition help'} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id('logo')}>Logo address (optional)</Label>
          <Input id={id('logo')} name="logoUrl" type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://…/logo.png" />
        </div>
        <div className="flex flex-wrap gap-6 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" name="considersRelocation" checked={relocation} onChange={(e) => setRelocation(e.target.checked)} className="size-4" />
            We consider candidates who would relocate
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" name="published" checked={published} onChange={(e) => setPublished(e.target.checked)} className="size-4" />
            Show it on our public employer page
          </label>
        </div>
        <SubmitButton pendingLabel="Saving…">{published ? 'Save and publish' : 'Save profile'}</SubmitButton>
        {state?.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        {state?.ok && <p role="status" className="text-sm text-emerald-800">{state.message}</p>}
      </form>
      <div>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Preview</p>
        <MemberProfileSection
          track={false}
          headingClass="text-lg font-semibold"
          p={{ memberCompanyId, orgName, companyName, logoUrl: logoUrl || null, about: about.trim() || null, whyWorkHere: why.trim() || null, benefits: parseBenefits(benefits), considersRelocation: relocation, openRoles }}
        />
      </div>
    </div>
  )
}
