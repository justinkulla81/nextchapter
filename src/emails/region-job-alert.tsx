import { Card, CardEmail, Headline, INK, LinkButton, MUTED, Wordmark } from '@/lib/email/card-layout'

interface RegionJobAlertEmailProps {
  regionName: string
  orgName: string
  /** "accounting jobs", "all new jobs" */
  label: string
  jobs: { title: string; company: string; location: string; href: string }[]
  boardUrl: string
  unsubscribeUrl: string
  /** "Did you apply?" for jobs they opened from the board (src/lib/regions/apply-confirm.ts): at most three, each asked once. */
  applyChecks?: { job: string; yesUrl: string; noUrl: string }[]
}

/** The weekly region job alert: up to eight new jobs on the region's board that match the person's choice. */
export default function RegionJobAlertEmail({ regionName, orgName, label, jobs, boardUrl, unsubscribeUrl, applyChecks = [] }: RegionJobAlertEmailProps) {
  const headline = `${jobs.length} new ${jobs.length === 1 ? 'job' : 'jobs'} in ${regionName}`
  return (
    <CardEmail
      audience="candidate"
      preheader={`${headline}: ${label}`}
      footer={
        <>
          You get this because you asked for {label} in {regionName} from {orgName}’s job board on launchyournextchapter.com. At most one email a week.{' '}
          <a href={unsubscribeUrl} style={{ color: MUTED }}>
            Unsubscribe
          </a>
        </>
      }
    >
      <Card pad="28px 32px 36px">
        <Wordmark label={`${regionName} jobs`} />
        <Headline>{headline}</Headline>
        {applyChecks.map((c) => (
          <p key={c.yesUrl} style={{ margin: '0 0 12px', fontSize: '15px', lineHeight: '1.5', color: INK }}>
            <strong>Did you apply to {c.job}?</strong> <a href={c.yesUrl}>Yes</a> · <a href={c.noUrl}>No</a>
          </p>
        ))}
        <p style={{ margin: '0 0 18px', fontSize: '15px', color: MUTED }}>For {label}, newest first. Each is open on the employer’s own career site.</p>
        <div style={{ textAlign: 'left', margin: '0 0 28px' }}>
          {jobs.map((j) => (
            <p key={j.href} style={{ margin: '0 0 14px', fontSize: '16px', lineHeight: '1.5', color: MUTED }}>
              <a href={j.href} style={{ fontWeight: 600, color: INK }}>
                {j.title}
              </a>
              <br />
              {j.company} · {j.location}
            </p>
          ))}
        </div>
        <LinkButton href={boardUrl}>See every job in {regionName}</LinkButton>
      </Card>
    </CardEmail>
  )
}
