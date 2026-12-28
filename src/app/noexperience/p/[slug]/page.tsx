import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { NOINDEX } from '@/lib/seo/canonical'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import { CrucibleSkillProfile } from '@/components/crucible/CrucibleSkillProfile'
import { loadCrucibleProof } from '@/lib/crucible/proof-data'
import { isCrucibleProofOwner } from '@/app/noexperience/actions'
import { NEN_BASE_URL, linkedInAddUrl, proofUrl } from '@/lib/crucible/proof'

// A grad's public proof page, published by them from their results (opt-in,
// and they can take it down). Kept out of search: it is shared by link.
export const dynamic = 'force-dynamic'

const TIER_WORD = { EASY: 'Warm-up', MEDIUM: 'Standard', HARD: 'Hard mode' } as const
const VERDICT_WORD = { SHIP: 'Ship', BLOCK: 'Block', SHIP_WITH_CONDITIONS: 'Ship with conditions' } as const

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const proof = await loadCrucibleProof(slug).catch(() => null)
  if (!proof) return { ...NOINDEX, title: { absolute: 'noexperienceneeded.ai' } }
  const title = `${proof.displayName} scored ${proof.score} on the noexperienceneeded.ai challenge`
  const description = `${proof.trackLabel}. ${proof.band}. Judgment, AI fluency and communication, each with the evidence behind it, and what they followed through on.`
  return {
    ...NOINDEX,
    title: { absolute: title },
    description,
    alternates: { canonical: proofUrl(slug) },
    openGraph: { title, description, url: proofUrl(slug), siteName: 'noexperienceneeded.ai', type: 'profile' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function CrucibleProofPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const proof = await loadCrucibleProof(slug)
  if (!proof) notFound()
  const owner = await isCrucibleProofOwner(proof.sessionId)
  const date = (proof.completedAt ?? proof.publishedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-8 px-6 py-10">
        {owner && (
          <div className="rounded-lg bg-brand/10 p-3 text-sm text-foreground">
            This is your public page. Share the link, or{' '}
            <Link href="/noexperience/test" className="font-medium text-primary underline underline-offset-4">
              go to your results
            </Link>{' '}
            to take it down.
            {proof.earnedBadge && (
              <>
                {' '}
                <a
                  href={linkedInAddUrl({ variant: proof.variant, slug: proof.slug, issuedAt: proof.publishedAt })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline underline-offset-4"
                >
                  Add the badge to LinkedIn
                </a>
                .
              </>
            )}
          </div>
        )}

        <section className="text-center">
          <p className="text-sm font-medium text-muted-foreground">
            {proof.displayName} · {proof.trackLabel} · {date}
          </p>
          <p className="mt-3 text-6xl font-bold text-foreground">{proof.score}</p>
          <p className="mt-1 text-lg font-semibold text-brand">{proof.band}</p>
          {proof.earnedBadge && (
            <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-navy/20 bg-white px-4 py-1.5 text-sm font-semibold text-navy">
              <span aria-hidden>✓</span> Verified badge: {proof.badgeName}
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Highest levels reached: judgment {TIER_WORD[proof.tiers.qa]}, prompting {TIER_WORD[proof.tiers.prompt]}, data{' '}
            {TIER_WORD[proof.tiers.dataset]}
          </p>
        </section>

        <section className="space-y-3">
          <h1 className="text-lg font-semibold text-foreground">Skill profile</h1>
          <p className="text-sm text-muted-foreground">
            Five short work tasks with AI allowed: judge an AI&apos;s work, write a prompt, read a dataset, decide whether a test
            result holds up, and get a better answer out of an AI. Each skill below shows what it&apos;s based on.
          </p>
          <CrucibleSkillProfile skills={proof.skills} />
        </section>

        <section className="space-y-2 rounded-lg border border-border bg-white p-4">
          <h2 className="text-sm font-semibold text-foreground">Their call on an AI&apos;s work</h2>
          <p className="text-sm text-muted-foreground">{proof.call.scenarioTitle}</p>
          <p className="text-sm text-foreground">
            Verdict: <span className="font-semibold">{proof.call.verdict ? VERDICT_WORD[proof.call.verdict] : 'None'}</span> ·{' '}
            {proof.call.caught ? 'caught the real problem' : 'missed the real problem'}
          </p>
          {proof.call.reason && <p className="text-sm italic text-muted-foreground">“{proof.call.reason}”</p>}
        </section>

        <section className="space-y-2 text-center text-sm text-muted-foreground">
          {proof.earnedBadge && (
            <p>
              The badge is an Open Badges credential. Anyone can check it at{' '}
              <a href={`${NEN_BASE_URL}/badge/assertion/${proof.slug}`} className="text-primary underline underline-offset-4">
                its verification record
              </a>
              .
            </p>
          )}
          <p>
            <Link href="/noexperience" className="font-medium text-primary underline underline-offset-4">
              Take the challenge yourself
            </Link>
          </p>
        </section>
      </main>
    </div>
  )
}
