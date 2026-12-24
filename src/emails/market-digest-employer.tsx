import { Body, Card, CardEmail, Headline, MUTED, Small, Wordmark } from '@/lib/email/card-layout'
import { Button } from '@/lib/email/card-layout'
import { MemberValueSection } from './member-value-section'
import type { ValueSection } from '@/lib/workforce/member-value-report'

interface CandidateMatchLine {
  displayName: string
  roleTitle: string
  matchLabel: string
  locked: boolean
}

interface MarketDigestEmployerEmailProps {
  contactName: string | null
  companyName: string
  matchLines: CandidateMatchLine[]
  nuggetTitle: string | null
  nuggetUrl: string | null
  nuggetSummary: string | null
  portalUrl: string
  unsubscribeUrl: string
  /** Get noticed (src/lib/get-noticed/): people from the board who applied in the employer's own system and flagged it. */
  flagged?: { items: { name: string; jobTitle: string; appliedOn: string; dossierUrl: string }[]; more: number; trackerUrl: string | null } | null
  /** First digest of the month: last month's mover-interest counts, one per member company (counts only, under 10 withheld). */
  movers?: MoverLine[]
  /** First digest of the quarter: the member value report, one per paid regional organization the company is a member of. */
  value?: ValueSection[]
}

export interface MoverLine {
  orgName: string
  areaLabel: string
  monthLabel: string
  companyName: string
  people: string
  opened: string
  saved: string
  applied: string
  markets: { name: string; text: string }[]
  /** "Did you hire anyone through the <org> board in <month>?" (src/lib/regions/apply-confirm.ts). Both links open a page. */
  hireCheck?: { question: string; yesUrl: string; noUrl: string } | null
}

export default function MarketDigestEmployerEmail({
  contactName,
  companyName,
  matchLines,
  nuggetTitle,
  nuggetUrl,
  nuggetSummary,
  portalUrl,
  unsubscribeUrl,
  flagged = null,
  movers = [],
  value = [],
}: MarketDigestEmployerEmailProps) {
  return (
    <CardEmail
      preheader={matchLines.length > 0 ? `${matchLines.length} matches for what you're hiring this week.` : 'Your Weekly Market Digest.'}
      audience="employer"
      footer={<a href={unsubscribeUrl} style={{ color: MUTED }}>Unsubscribe from the Weekly Market Digest</a>}
    >
      <Card pad="28px 32px 36px">
        <Wordmark label="Market digest employer" />
        <Headline>Your Weekly Market Digest</Headline>
        <Body>Hi {contactName || `the ${companyName} team`},</Body>
        {value.map((v) => (
          <MemberValueSection key={`${v.institutionId}-${v.memberCompanyId}`} s={v} />
        ))}
        {flagged && flagged.items.length > 0 && (
          <>
            <Body>
              <strong>These people from the board applied in your own system this week and asked us to let you know.</strong> Each shared their Dossier{value.length ? '' : ' (their candidate profile)'} with you. Find them in your applicant system by name and job.
            </Body>
            <ul style={{ margin: '0 0 16px', paddingLeft: 20, fontSize: '16px', lineHeight: '1.6' }}>
              {flagged.items.map((f, i) => (
                <li key={`${f.dossierUrl}-${i}`}>
                  <strong>{f.name}</strong>, {f.jobTitle}, applied {f.appliedOn}. <a href={f.dossierUrl}>Open the Dossier</a>
                </li>
              ))}
            </ul>
            {(flagged.more > 0 || flagged.trackerUrl) && (
              <Body>
                {flagged.more > 0 ? `And ${flagged.more} more. ` : ''}
                {flagged.trackerUrl && <a href={flagged.trackerUrl}>See them all in your applicant tracker</a>}
              </Body>
            )}
          </>
        )}
        {movers.map((m) => (
          <div key={`${m.orgName}-${m.companyName}`}>
            <Body>
              <strong>Relocators to {m.areaLabel} who looked at {m.companyName} jobs in {m.monthLabel}</strong>, from {m.orgName}: {m.people} people. Opened a job: {m.opened}. Saved a job: {m.saved}. Applied: {m.applied}.
              {m.markets.length > 0 && ` Moving from: ${m.markets.map((k) => `${k.name} (${k.text})`).join(', ')}.`}
            </Body>
            {m.hireCheck && (
              <Body>
                <strong>{m.hireCheck.question}</strong> <a href={m.hireCheck.yesUrl}>Yes, tell us who</a> · <a href={m.hireCheck.noUrl}>No</a>
              </Body>
            )}
          </div>
        ))}
        {movers.length > 0 && <div style={{ marginBottom: 16 }}><Small>Counts of people only, never names. A count under 10 shows as &ldquo;Fewer than 10&rdquo;.</Small></div>}
        {matchLines.length > 0 && (
          <>
            <Body>Here&apos;s who&apos;s a match for what you&apos;re hiring this week.</Body>
            <ul style={{ margin: '0 0 16px', paddingLeft: 20, fontSize: '16px', lineHeight: '1.6' }}>
              {matchLines.map((m, i) => (
                <li key={`${m.roleTitle}-${i}`}>
                  {m.locked ? m.displayName : <strong>{m.displayName}</strong>} — {m.matchLabel} for {m.roleTitle}
                </li>
              ))}
            </ul>
          </>
        )}
        {nuggetTitle && nuggetUrl && (
          <Body>
            <strong>Worth a read:</strong> <a href={nuggetUrl}>{nuggetTitle}</a>
            {nuggetSummary && ` — ${nuggetSummary}`}
          </Body>
        )}
        <Button campaign="market_digest_employer" href={portalUrl}>See your matches →</Button>
      </Card>
    </CardEmail>
  )
}
