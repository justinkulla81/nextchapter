'use client'

import { useActionState, useState } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { ExistingAccountNotice } from '@/components/auth/ExistingAccountNotice'
import { submitCareerApplication, registerFromApplication, sendPendingApplication } from '@/app/careers/apply/actions'
import { FileInput } from '@/components/ui/file-input'

export interface ApplyRoleOption {
  slug: string
  title: string
}

const OTHER = 'other'
const SELECT =
  'w-full rounded-lg border border-input bg-white px-3 py-2 text-sm text-foreground outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20'

/** Upload a resume for a role, then create the free account the application is sent from, with that same resume. */
export function ApplyForm({ roles, initialRole, signedIn }: { roles: ApplyRoleOption[]; initialRole?: string; signedIn: boolean }) {
  const posthog = usePostHog()
  const [state, formAction] = useActionState(submitCareerApplication, undefined)
  const [roleSlug, setRoleSlug] = useState(roles.some((r) => r.slug === initialRole) ? (initialRole as string) : '')

  if (state?.submitted) {
    const s = state.submitted
    return s.sent ? <Confirmation firstName={s.firstName} /> : <CreateAccountStep {...s} />
  }

  return (
    <form
      action={formAction}
      // React resets a form after its action; what was typed must survive a refusal.
      onReset={(e) => e.preventDefault()}
      className="space-y-4"
      noValidate
    >
      {/* More than four choices, so a dropdown (design principles). */}
      <div className="space-y-1.5">
        <Label htmlFor="roleSlug">Role you are applying for</Label>
        <select
          id="roleSlug"
          name="roleSlug"
          value={roleSlug}
          required
          onChange={(e) => {
            setRoleSlug(e.target.value)
            posthog?.capture('career_apply_role_selected', { roleSlug: e.target.value })
          }}
          className={SELECT}
        >
          <option value="" disabled>Choose a role</option>
          {roles.map((r) => <option key={r.slug} value={r.slug}>{r.title}</option>)}
          <option value={OTHER}>My role is not listed</option>
        </select>
      </div>

      {roleSlug === OTHER && (
        <div className="space-y-1.5">
          <Label htmlFor="note">What would you do at NextChapter?</Label>
          <textarea id="note" name="note" rows={4} required maxLength={1000} className={`${SELECT} resize-y`} />
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="file">Resume (PDF or Word, up to 4 MB)</Label>
        <p className="text-sm text-muted-foreground">Your name and email address need to be on it. We read them from the resume.</p>
        <FileInput id="file" name="file" kind="resume" accept=".pdf,.docx" required />
      </div>

      {state?.error && <p role="alert" className="text-sm font-medium text-error">{state.error}</p>}

      <SubmitButton size="lg" variant="cta" pendingLabel="Reading your resume…">{signedIn ? 'Send application' : 'Continue'}</SubmitButton>
    </form>
  )
}

export function Confirmation({ firstName }: { firstName?: string }) {
  return (
    <div role="status" className="rounded-xl border border-success/30 bg-success/5 p-6">
      <p className="text-lg font-semibold text-navy">Thanks{firstName ? `, ${firstName}` : ''}. We got your application.</p>
      <p className="mt-2 text-sm text-muted-foreground">We will be in touch if there is a fit.</p>
    </div>
  )
}

function CreateAccountStep({ applicationId, claimToken, firstName, roleTitle }: { applicationId: string; claimToken: string; firstName: string; roleTitle: string }) {
  const [state, registerAction] = useActionState(registerFromApplication, undefined)

  if (state?.existingAccountFound) return <ExistingAccountNotice needsPassword={false} email={state.existingAccountEmail} next="/careers/apply" />
  if (state?.existingAccountNeedsPassword) return <ExistingAccountNotice needsPassword email={state.existingAccountEmail} />

  return (
    <div role="status" className="space-y-4 rounded-xl border border-border bg-off-white p-6">
      <div>
        <p className="text-lg font-semibold text-navy">One step left, {firstName}: create your free account</p>
        <p className="mt-2 text-sm text-muted-foreground">
          You apply to NextChapter through NextChapter. We use the resume you just uploaded to set up your profile, and your application
          {roleTitle === 'Not listed' ? '' : ` for ${roleTitle}`} goes to our hiring team as soon as your account is ready.
        </p>
      </div>
      {state?.error && <p role="alert" className="text-sm font-medium text-error">{state.error}</p>}
      <form action={registerAction}>
        <input type="hidden" name="applicationId" value={applicationId} />
        <input type="hidden" name="claimToken" value={claimToken} />
        <SubmitButton size="lg" variant="cta" pendingLabel="Setting up your account…">Create my account</SubmitButton>
      </form>
    </div>
  )
}

/** For a member who logged in after starting an application here: send it without uploading again. */
export function SendPendingApplication({ roleTitle }: { roleTitle: string }) {
  const [state, action] = useActionState(sendPendingApplication, undefined)
  return (
    <form action={action} className="space-y-4 rounded-xl border border-border bg-off-white p-6">
      <p className="text-lg font-semibold text-navy">Your application{roleTitle === 'Not listed' ? '' : ` for ${roleTitle}`} is ready to send</p>
      {state?.error && <p role="alert" className="text-sm font-medium text-error">{state.error}</p>}
      <SubmitButton size="lg" variant="cta" pendingLabel="Sending…">Send my application</SubmitButton>
    </form>
  )
}
