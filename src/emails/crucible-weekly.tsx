import { Button, Card, CardEmail, Headline, Lead, MUTED } from '@/lib/email/card-layout'

interface CrucibleWeeklyEmailProps {
  scenarioTitle: string
  teaser: string
  weeklyUrl: string
  unsubscribeUrl: string
  // One click to tell us (and the group that invited them) they got a job.
  employedUrl?: string
}

function NenWordmark() {
  return (
    <p style={{ margin: '0 0 28px', fontSize: '22px', fontWeight: 700, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
      <span style={{ color: '#7A9900' }}>no</span>
      <span style={{ color: '#6b7280', fontWeight: 400 }}>experience</span>
      <span style={{ color: '#C2168A' }}>needed</span>
      <span style={{ color: '#1478C8' }}>.ai</span>
    </p>
  )
}

// Monday email to people who opted in on their results or the weekly page.
export default function CrucibleWeeklyEmail({ scenarioTitle, teaser, weeklyUrl, unsubscribeUrl, employedUrl }: CrucibleWeeklyEmailProps) {
  return (
    <CardEmail
      audience="candidate"
      preheader={`This week: ${scenarioTitle}`}
      footer={
        <span style={{ color: MUTED }}>
          {employedUrl && (
            <>
              Got a job? <a href={employedUrl} style={{ color: MUTED }}>Tell us</a>.{' '}
            </>
          )}
          You asked for the weekly challenge on noexperienceneeded.ai. <a href={unsubscribeUrl} style={{ color: MUTED }}>Unsubscribe</a>
        </span>
      }
    >
      <Card pad="28px 32px 36px">
        <NenWordmark />
        <Headline>This week&apos;s AI mistake: {scenarioTitle}</Headline>
        <Lead>{teaser}</Lead>
        <Lead>About 3 minutes. See how many others caught it, and add it to your record.</Lead>
        <Button href={weeklyUrl}>Take this week&apos;s challenge</Button>
      </Card>
    </CardEmail>
  )
}
