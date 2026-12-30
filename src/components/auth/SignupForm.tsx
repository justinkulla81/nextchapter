'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClientLazy } from '@/lib/supabase/client-lazy'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { GoogleButton } from './GoogleButton'
import { posthog } from '@/lib/posthog/client'
import { TermsNotice } from '@/components/auth/TermsNotice'

export function SignupForm() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [existingAccount, setExistingAccount] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const supabase = await createClientLazy()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    })

    if (error) {
      setLoading(false)
      setError(error.message)
      return
    }

    // Supabase's signUp() returns a fake-success shape (no error, no
    // session) for an email that already has a confirmed account, rather
    // than erroring — the one real signal is an empty `identities` array.
    // Without this check we'd tell someone to check an email Supabase never
    // actually sends.
    if (data.user && data.user.identities?.length === 0) {
      posthog.capture('account_confirmation_blocked', { surface: 'signup_page', reason: 'existing_account' })
      setLoading(false)
      setExistingAccount(true)
      return
    }

    // With email confirmation disabled at the Supabase project level, signUp
    // returns an active session immediately — go straight into onboarding
    // rather than making a lead wait on a confirmation email before they can
    // even start the assessment. The "check your email" fallback below only
    // applies if confirmation is ever re-enabled and no session comes back.
    if (data.session) {
      // Leave loading true — we're navigating away, so there's no moment
      // where the button should look idle again before the new page appears.
      router.push('/onboarding')
      return
    }

    posthog.capture('account_confirmation_sent', { surface: 'signup_page' })
    setLoading(false)
    setSent(true)
  }

  if (existingAccount) {
    return (
      <div className="space-y-3 rounded-lg border border-border p-4">
        <p className="text-sm text-foreground">
          Looks like you already have an account with this email — log in instead of starting a
          new one.
        </p>
        <button
          type="button"
          className="inline-block text-sm font-medium text-primary underline underline-offset-4"
          onClick={() => router.push(`/auth/login?email=${encodeURIComponent(email)}`)}
        >
          Log in
        </button>
      </div>
    )
  }

  if (sent) {
    return (
      <p className="text-sm text-muted-foreground">
        Check <span className="font-medium">{email}</span> for a confirmation link to finish
        creating your account.
      </p>
    )
  }

  return (
    <div className={cn('space-y-4', loading && 'cursor-progress [&_*]:cursor-progress')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <TermsNotice action="“Create account” or “Continue with Google”" />
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">Or</span>
        </div>
      </div>
      <GoogleButton />
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <button
          type="button"
          className="underline underline-offset-4"
          onClick={() => router.push('/auth/login')}
        >
          Log in
        </button>
      </p>
    </div>
  )
}
