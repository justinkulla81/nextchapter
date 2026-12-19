import { Button, Card, CardEmail, Headline, Lead, MUTED, Small, Wordmark } from '@/lib/email/card-layout'

interface JobAlertConfirmEmailProps {
  /** What they asked for, as a phrase: "new jobs matching marketing manager in Chicago". */
  what: string
  confirmUrl: string
  unsubscribeUrl: string
  /** A course path (/ai-courses) reads differently from an alert: one link, nothing recurring is promised. */
  variant?: 'course_path' | 'ai_retraining'
  /** The one follow-up to a confirmation that was never clicked. */
  reminder?: boolean
  /** Jobs the search finds right now (2026-12-19): the alert gives them something on the first email, and the button keeps them coming. */
  jobs?: { title: string; company: string; location: string | null; href: string }[]
}

/** Sent once after someone saves a job search. Alerts start only after they click. */
export default function JobAlertConfirmEmail({ what, confirmUrl, unsubscribeUrl, variant, reminder, jobs }: JobAlertConfirmEmailProps) {
  return (
    <CardEmail
      preheader="Confirm your email alerts"
      audience="candidate"
      footer={<a href={unsubscribeUrl} style={{ color: MUTED }}>Unsubscribe</a>}
    >
      <Card pad="28px 32px 36px">
        <Wordmark label="Job alert confirm" />
        {variant === 'ai_retraining' ? (
          <>
            <Headline>Confirm your interest in AI retraining</Headline>
            <Lead>You asked about {what}. One click confirms it is you.</Lead>
            <Button href={confirmUrl}>Yes, that is me</Button>
          </>
        ) : variant === 'course_path' ? (
          <>
            <Headline>Your AI course path</Headline>
            <Lead>You asked for {what}. One click opens it.</Lead>
            <Button href={confirmUrl}>Open my course path</Button>
          </>
        ) : jobs?.length ? (
          <>
            <Headline>{reminder ? 'Still want these jobs?' : `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'} for your alert, open now`}</Headline>
            <Lead>You asked for {what}. Here is what is open today:</Lead>
            {jobs.map((j) => (
              <div key={j.href} style={{ margin: '0 0 14px' }}>
                <a href={j.href} style={{ fontWeight: 600, color: '#1b2a4a', textDecoration: 'underline' }}>{j.title}</a>
                <div style={{ color: MUTED, fontSize: 14 }}>{[j.company, j.location].filter(Boolean).join(' · ')}</div>
              </div>
            ))}
            <Lead>Want the new ones as they open? One click and we keep them coming, at most one email a day.</Lead>
            <Button href={confirmUrl}>Keep these coming</Button>
          </>
        ) : (
          <>
            <Headline>{reminder ? 'Still want these alerts?' : 'Confirm your email alerts'}</Headline>
            <Lead>
              {reminder ? `A few days ago you asked for ${what}. We have not started because we are waiting for your yes. ` : `You asked for ${what}. `}One click and we start. We send at most one email a day, and only when there is something new.
            </Lead>
            <Button href={confirmUrl}>Yes, send me the alerts</Button>
          </>
        )}
        <Small>{variant === 'ai_retraining' ? 'If you did not ask for this, ignore this email and nothing will be sent.' : reminder ? 'This is the only reminder. If you do not want alerts, ignore this email and nothing will be sent.' : 'If you did not ask for this, ignore this email and nothing will be sent.'}</Small>
      </Card>
    </CardEmail>
  )
}
