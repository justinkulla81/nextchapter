import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'

// What a worker sees after signing up on a rapid response page (owner brief, 2026-12-21): their account starts from the
// personal link the organization just emailed, so the one action is to open that email. Someone already on NextChapter signs in.
export function RapidSignedUp({ slug, email, orgName, emailed, joined, lead }: { slug: string; email: string; orgName: string; emailed?: boolean; joined?: boolean; lead?: string }) {
  const signIn = `/auth/login?next=${encodeURIComponent(`/i/${slug}/welcome`)}`
  if (joined)
    return (
      <div role="status" className="space-y-3">
        <p className="text-lg">{lead ? `${lead} ` : ''}You already have a NextChapter account with {email}.</p>
        <Link href={signIn} className={buttonVariants({ size: 'lg' })}>
          Sign in to continue
        </Link>
      </div>
    )
  return (
    <div role="status" className="space-y-3">
      <p className="text-lg">{lead ? `${lead} ` : ''}{emailed ? `Check ${email}: ${orgName} just sent your personal link.` : `Next, open your free NextChapter account with ${email}.`}</p>
      <p className="text-sm text-muted-foreground">
        {emailed ? 'It opens your account with the layoff already filled in: upload your résumé, get your plan and the jobs near you that fit it.' : `Sign in with that email and we’ll find you on ${orgName}’s list.`}
      </p>
      {!emailed && (
        <Link href={`/i/${slug}/join`} className={buttonVariants({ size: 'lg' })}>
          Create my account
        </Link>
      )}
      <p className="text-sm text-muted-foreground">{orgName} sees that you joined, and only what you choose to share about your search.</p>
    </div>
  )
}
