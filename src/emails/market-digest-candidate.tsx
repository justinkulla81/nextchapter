import { Button, Card, CardEmail, Headline, Hero, Lead, MUTED, Wordmark } from '@/lib/email/card-layout'

interface MarketDigestCandidateEmailProps {
  firstName: string | null
  introCopy: string | null
  openRoles: number | null
  /** A minimum: some jobs name no industry. */
  openRolesInIndustry: number | null
  /** What was counted: "director-level Operations roles in Massachusetts". */
  openRolesLabel: string | null
  blsYoyChangePct: number | null
  nuggetTitle: string | null
  nuggetUrl: string | null
  nuggetSummary: string | null
  /** The article is one of our own tips (a page on this site), not an outside read. */
  nuggetIsTip?: boolean
  aiMarketText?: string | null
  /** This week's job-search tip from advice@: who it came from, and a link only when it came from an article. */
  tip?: { headline: string; text: string; sourceLabel: string; url: string | null } | null
  /** Courses added this week that are tagged for the member's field; at most two. */
  courses?: { title: string; sponsor: string | null; level: string; free: boolean; field: string; url: string }[]
  /**
   * Get noticed (src/lib/get-noticed/): "Did you apply?" (at most three jobs, src/lib/regions/apply-confirm.ts), "viewed by" and the
   * follow-up note.
   */
  noticed?: {
    prompts: { job: string; yesUrl: string; notYetUrl: string }[]
    seen: { companyName: string; jobTitle: string }[]
    nudge: { companyName: string; jobTitle: string; mailtoUrl: string; copyUrl: string } | null
  } | null
  /** "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): one partner region hiring in the member's field, at most once a week. */
  relocation?: { title: string; text: string; url: string } | null
  /** "Employers in <region> viewed your profile this week: N" (N ≥ 1; never names them). */
  viewsLine?: string | null
  dashboardUrl: string
  unsubscribeUrl: string
}

export default function MarketDigestCandidateEmail({
  firstName,
  introCopy,
  openRoles,
  openRolesInIndustry,
  openRolesLabel,
  blsYoyChangePct,
  nuggetTitle,
  nuggetUrl,
  nuggetSummary,
  nuggetIsTip,
  aiMarketText,
  tip = null,
  courses = [],
  noticed = null,
  relocation = null,
  viewsLine = null,
  dashboardUrl,
  unsubscribeUrl,
}: MarketDigestCandidateEmailProps) {
  return (
    <CardEmail
      preheader="Here's this week's market update for your target role."
      audience="candidate"
      footer={
        <a href={unsubscribeUrl} style={{ color: MUTED }}>
          Unsubscribe from the Weekly Market Digest
        </a>
      }
    >
      <Card pad="28px 32px 36px">
        <Wordmark label="Market digest candidate" />
        <Headline>Hi {firstName || 'there'}, here&apos;s this week&apos;s market update for your target role.</Headline>
        {noticed?.seen.map((s) => (
          <Lead key={`${s.companyName}-${s.jobTitle}`}>
            <strong>{s.companyName} opened the profile you shared</strong> ({s.jobTitle}).
          </Lead>
        ))}
        {viewsLine && (
          <Lead>
            <strong>{viewsLine}</strong>
          </Lead>
        )}
        {noticed?.prompts.map((p) => (
          <Lead key={p.yesUrl}>
            <strong>Did you apply to {p.job}?</strong> <a href={p.yesUrl}>Yes</a> · <a href={p.notYetUrl}>Not yet</a>
          </Lead>
        ))}
        {noticed?.nudge && (
          <Lead>
            <strong>No word from {noticed.nudge.companyName} on {noticed.nudge.jobTitle} yet?</strong> A short follow-up to someone you know there helps. We wrote one for you:{' '}
            <a href={noticed.nudge.mailtoUrl}>open it in your email</a> or <a href={noticed.nudge.copyUrl}>copy it from Home</a>.
          </Lead>
        )}
        {openRolesInIndustry !== null && openRolesInIndustry > 0 && (
          <Hero value={`${openRolesInIndustry.toLocaleString()}+`} caption={`open ${openRolesLabel ?? 'roles'} in the industries you're targeting`} />
        )}
        {introCopy && <Lead>{introCopy}</Lead>}
        {openRoles !== null && (
          <Lead>
            {openRolesInIndustry ? 'Across every industry, there are ' : 'There are '}
            <strong>{openRoles.toLocaleString()}</strong> open {openRolesLabel ?? 'roles'} on our job board.
          </Lead>
        )}
        {blsYoyChangePct !== null && (
          <Lead>
            Employment in this field is {blsYoyChangePct >= 0 ? 'up' : 'down'}{' '}
            <strong>{Math.abs(blsYoyChangePct).toFixed(1)}%</strong> year over year.
          </Lead>
        )}
        {aiMarketText && <Lead>{aiMarketText}</Lead>}
        {nuggetTitle && nuggetUrl && (
          <Lead>
            <strong>{nuggetIsTip ? 'Tip from NextChapter:' : 'Worth a read:'}</strong> <a href={nuggetUrl}>{nuggetTitle}</a>
            {nuggetSummary && ` — ${nuggetSummary}`}
          </Lead>
        )}
        {tip && (
          <Lead>
            <strong>Job search tip: {tip.headline}.</strong> {tip.text}{' '}
            <span style={{ color: MUTED }}>
              {tip.sourceLabel}
              {tip.url ? (
                <>
                  {' '}
                  (<a href={tip.url}>read it</a>)
                </>
              ) : null}
              .
            </span>
          </Lead>
        )}
        {courses.map((c) => (
          <Lead key={c.url}>
            <strong>New course for {c.field.toLowerCase()} roles:</strong> <a href={c.url}>{c.title}</a>
            {` (${[c.sponsor, c.level, c.free ? 'free' : null].filter(Boolean).join(', ')})`}
          </Lead>
        ))}
        {relocation && (
          <Lead>
            <strong>{relocation.title}.</strong> {relocation.text} <a href={relocation.url}>See the jobs and the help</a>
          </Lead>
        )}
        <Button campaign="market_digest" href={dashboardUrl}>Go to your dashboard</Button>
      </Card>
    </CardEmail>
  )
}
