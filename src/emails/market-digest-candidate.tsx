import { Button, Card, CardEmail, Headline, Hero, Lead, MUTED, Wordmark } from '@/lib/email/card-layout'

interface MarketDigestCandidateEmailProps {
  firstName: string | null
  introCopy: string | null
  adzunaCount: number | null
  adzunaIdealCount: number | null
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
  dashboardUrl: string
  unsubscribeUrl: string
}

export default function MarketDigestCandidateEmail({
  firstName,
  introCopy,
  adzunaCount,
  adzunaIdealCount,
  blsYoyChangePct,
  nuggetTitle,
  nuggetUrl,
  nuggetSummary,
  nuggetIsTip,
  aiMarketText,
  tip = null,
  courses = [],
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
        {adzunaIdealCount !== null && (
          <Hero
            value={adzunaIdealCount.toLocaleString()}
            caption="open roles match your target title, industry, and location"
          />
        )}
        {introCopy && <Lead>{introCopy}</Lead>}
        {adzunaIdealCount !== null && (
          <Lead>The closest read we have on what&apos;s realistically open to you right now.</Lead>
        )}
        {adzunaCount !== null && (
          <Lead>
            {adzunaIdealCount !== null ? 'A broader search on just your target title turns up ' : ''}
            <strong>{adzunaCount.toLocaleString()}</strong>{' '}
            open roles matching your target title{adzunaIdealCount !== null ? ' across any industry or location' : ' — a rough read on how active the market is right now'}.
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
        <Button campaign="market_digest" href={dashboardUrl}>Go to your dashboard</Button>
      </Card>
    </CardEmail>
  )
}
