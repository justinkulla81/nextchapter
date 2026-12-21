import { Button, Card, CardEmail, Headline, Lead, MUTED } from '@/lib/email/card-layout'

interface CrucibleScoreUpdatedEmailProps {
  score: number
  previousScore: number
  partsGraded: string[]
  resultsUrl: string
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

// Sent once, when a part we couldn't grade during the test has been graded and the score changed.
export default function CrucibleScoreUpdatedEmail({ score, previousScore, partsGraded, resultsUrl }: CrucibleScoreUpdatedEmailProps) {
  return (
    <CardEmail
      audience="candidate"
      preheader={`Your full score is in: ${score}/100`}
      footer={<span style={{ color: MUTED }}>You got this because a part of your challenge couldn&apos;t be graded right away. We send it once.</span>}
    >
      <Card pad="28px 32px 36px">
        <NenWordmark />
        <Headline>Your full score is in: {score}/100</Headline>
        <Lead>
          During your challenge we couldn&apos;t grade {partsGraded.join(' and ')}, so your score of {previousScore} counted only
          the parts we could grade. We&apos;ve now graded everything, and your score is {score}.
        </Lead>
        <Button href={resultsUrl}>See your results</Button>
      </Card>
    </CardEmail>
  )
}
