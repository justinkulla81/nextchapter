import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import JobAlertConfirmEmail from '@/emails/job-alert-confirm'

describe('job alert confirmation with jobs', () => {
  const base = { what: 'new jobs matching quality manager in Seattle', confirmUrl: 'https://x.test/confirm', unsubscribeUrl: 'https://x.test/u' }

  it('shows the jobs open now and asks to keep them coming', () => {
    const html = renderToStaticMarkup(
      <JobAlertConfirmEmail {...base} jobs={[{ title: 'Quality Manager', company: 'Acme', location: 'Seattle, WA', href: 'https://x.test/api/job-alerts/click/t?j=abc' }]} />,
    )
    expect(html).toContain('1 job for your alert, open now')
    expect(html).toContain('Quality Manager')
    expect(html).toContain('https://x.test/api/job-alerts/click/t?j=abc')
    expect(html).toContain('Keep these coming')
  })

  it('falls back to the plain confirmation when the search finds nothing', () => {
    const html = renderToStaticMarkup(<JobAlertConfirmEmail {...base} jobs={[]} />)
    expect(html).toContain('Confirm your email alerts')
    expect(html).toContain('Yes, send me the alerts')
  })
})
