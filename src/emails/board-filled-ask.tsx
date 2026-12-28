import { Card, CardEmail, Headline, INK, Lead, MUTED, Wordmark } from '@/lib/email/card-layout'

interface BoardFilledAskEmailProps {
  orgName: string
  title: string
  company: string
  /** Signed one-click answers (src/lib/regions/board-owner-server.ts filledLink). */
  links: { yes: string; no: string; unsure: string }
}

const pill = { display: 'inline-block', margin: '0 8px 8px 0', padding: '10px 22px', borderRadius: '999px', border: `1px solid ${INK}`, color: INK, fontWeight: 600, textDecoration: 'none' } as const

/** The one question after a job posted through an organization's board closes, or 30 days on. One click answers it. */
export default function BoardFilledAskEmail({ orgName, title, company, links }: BoardFilledAskEmailProps) {
  return (
    <CardEmail
      audience="employer"
      preheader={`One click: was your ${title} job filled?`}
      footer={<>You get this once, because {company} posted this job through {orgName}’s job board on launchyournextchapter.com.</>}
    >
      <Card pad="28px 32px 36px">
        <Wordmark label={`${orgName} job board`} />
        <Headline>Did you fill your {title} job?</Headline>
        <Lead>One click answers it. {orgName} uses the answers to see whether its job board helps employers here hire.</Lead>
        <p style={{ margin: '0 0 8px' }}>
          <a href={links.yes} style={pill}>Yes</a>
          <a href={links.no} style={pill}>No</a>
          <a href={links.unsure} style={pill}>Not sure</a>
        </p>
        <p style={{ margin: '16px 0 0', fontSize: '14px', color: MUTED }}>If you say yes, the next page asks whether the hire came through the board.</p>
      </Card>
    </CardEmail>
  )
}
