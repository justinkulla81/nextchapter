'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { submitBountyClaim } from '@/app/dashboard/got-hired/actions'
import { FileInput } from '@/components/ui/file-input'

export function BountyClaimForm() {
  const [state, formAction, pending] = useActionState(submitBountyClaim, undefined)

  if (state?.submitted) {
    return (
      <div className="space-y-1">
        <p className="font-display text-xl font-semibold text-ink">Congratulations!</p>
        <p className="max-w-2xl text-base text-ink">
          Thank you for letting us know. We&apos;ll be reaching out with confirmation and payment
          next steps.
        </p>
      </div>
    )
  }

  return (
    <form
      action={formAction}
      // React resets a form after its action; what was typed must survive a refusal.
      onReset={(e) => e.preventDefault()}
      className={cn('space-y-5', pending && 'cursor-wait [&_*]:cursor-wait')}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="companyName">Company</Label>
          <Input id="companyName" name="companyName" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="roleTitle">Role</Label>
          <Input id="roleTitle" name="roleTitle" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="startDate">Start date</Label>
          <Input id="startDate" name="startDate" type="date" required />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="testimonial">Tell us about your experience with NextChapter</Label>
        <Textarea
          id="testimonial"
          name="testimonial"
          required
          minLength={20}
          rows={4}
          placeholder="What helped you land this role? We may feature this (with your permission) to help other Members."
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="offerLetter">Offer letter or written confirmation</Label>
        <FileInput id="offerLetter" name="offerLetter" exts={['pdf', 'png', 'jpg', 'jpeg']} accept=".pdf,.png,.jpg,.jpeg" required />
        <p className="text-xs text-muted-foreground">
          PDF or image (PNG or JPG), up to 4 MB. This is kept private — never shared publicly.
        </p>
      </div>

      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? 'Submitting…' : 'Submit for review'}
      </Button>
    </form>
  )
}
