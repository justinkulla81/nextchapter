import { Button, Card, CardEmail, Headline, Hero, Lead, MUTED, Wordmark } from '@/lib/email/card-layout'

interface MarketDigestRecruiterEmailProps {
  fullName: string
  specialty: string | null
  openRoles: number | null
  /** What was counted: "Finance roles in the US". */
  openRolesLabel: string | null
  blsYoyChangePct: number | null
  nuggetTitle: string | null
  nuggetUrl: string | null
  nuggetSummary: string | null
  portalUrl: string
  unsubscribeUrl: string
}

export default function MarketDigestRecruiterEmail({
  fullName,
  specialty,
  openRoles,
  openRolesLabel,
  blsYoyChangePct,
  nuggetTitle,
  nuggetUrl,
  nuggetSummary,
  portalUrl,
  unsubscribeUrl,
}: MarketDigestRecruiterEmailProps) {
  return (
    <CardEmail
      preheader={`Here's this week's market read for ${specialty || 'your specialty'}.`}
      audience="recruiter"
      footer={
        <a href={unsubscribeUrl} style={{ color: MUTED }}>
          Unsubscribe from the Weekly Market Digest
        </a>
      }
    >
      <Card pad="28px 32px 36px">
        <Wordmark label="Market digest recruiter" />
        <Headline>
          Hi {fullName.split(' ')[0]}, here&apos;s this week&apos;s market read for {specialty || 'your specialty'}.
        </Headline>
        {openRoles !== null && (
          <Hero value={openRoles.toLocaleString()} caption={`open ${openRolesLabel ?? 'roles'} on our job board`} />
        )}
        {blsYoyChangePct !== null && (
          <Lead>
            Employment in this field is {blsYoyChangePct >= 0 ? 'up' : 'down'}{' '}
            <strong>{Math.abs(blsYoyChangePct).toFixed(1)}%</strong> year over year.
          </Lead>
        )}
        {nuggetTitle && nuggetUrl && (
          <Lead>
            <strong>Worth a read:</strong> <a href={nuggetUrl}>{nuggetTitle}</a>
            {nuggetSummary && ` — ${nuggetSummary}`}
          </Lead>
        )}
        <Button href={portalUrl}>Go to your dashboard</Button>
      </Card>
    </CardEmail>
  )
}
