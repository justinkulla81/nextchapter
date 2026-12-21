import { Body, Card, CardEmail, CardGap, Headline, INK, LinkButton, MUTED, Small, Wordmark } from '@/lib/email/card-layout'
import type { WeeklyEmail } from '@/lib/workforce/weekly-email'

interface Props {
  orgName: string
  email: WeeklyEmail
  /** The tracked link for the one button. */
  buttonHref: string
  /** Where the admin turns the email off (Admin › Overview). */
  settingsHref: string
  preview?: boolean
}

// The Monday "what changed" email to an economic development organization's admins: one headline, the three numbers that moved
// most (each with why), one suggested decision and one button.
export default function OrgWeeklyEmail({ orgName, email, buttonHref, settingsHref, preview }: Props) {
  return (
    <CardEmail
      preheader={email.preheader}
      audience="organization"
      footer={
        <>
          You get this on Mondays because an admin at {orgName} turned it on.{' '}
          <a href={settingsHref} style={{ color: MUTED }}>
            Turn it off
          </a>
          .
        </>
      }
    >
      <Card pad="28px 32px 36px">
        <Wordmark label={preview ? 'Preview · Monday email' : 'Your Monday numbers'} />
        <Headline>{email.headline}</Headline>
        {email.changes.length === 0 ? (
          <Body>Nothing in your region or the markets you track moved enough to report this week.</Body>
        ) : (
          <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: '0 0 8px' }}>
            <tbody>
              {email.changes.map((c, i) => (
                <tr key={`${c.kind}-${c.cbsa ?? 'org'}-${i}`}>
                  <td style={{ padding: '0 0 18px', verticalAlign: 'top' }}>
                    <p style={{ margin: 0, fontSize: '17px', lineHeight: '1.5', fontWeight: 700, color: INK }}>
                      {c.figure}, {c.delta}
                    </p>
                    <p style={{ margin: '4px 0 0', fontSize: '15px', lineHeight: '1.55', color: MUTED }}>{c.why}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <CardGap />
      <Card pad="28px 32px 36px">
        <p style={{ margin: '0 0 6px', fontSize: '12px', letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 600, color: MUTED }}>One decision for this week</p>
        <Body>{email.decision.text}</Body>
        {/* The link is already tracked (/api/e/go adds the email tags on the way through), so it is left as given. */}
        <LinkButton href={buttonHref}>{email.decision.button}</LinkButton>
        <Small>Layoffs from state WARN notices; jobs from employers&apos; own career sites; claims from the U.S. Department of Labor.</Small>
      </Card>
    </CardEmail>
  )
}
