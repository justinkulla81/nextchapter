import { Body, FactList, MUTED, Small } from '@/lib/email/card-layout'
import { withEmailUtm } from '@/lib/email/utm'
import { valueCountsShown, valueLeadLines, valueRows, type ValueSection } from '@/lib/workforce/member-value-report'

// The quarterly member value report as a section of the employer email (src/lib/workforce/member-value-report.ts). No email of its own.

const safeColor = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#0b2545')

export function MemberValueSection({ s }: { s: ValueSection }) {
  const accent = safeColor(s.orgAccent)
  return (
    <div style={{ margin: '0 0 24px', borderTop: `4px solid ${accent}`, paddingTop: 16 }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ margin: '0 0 12px' }}>
        <tbody>
          <tr>
            {s.orgLogoUrl && (
              <td width={48} style={{ verticalAlign: 'middle', paddingRight: 12 }}>
                <img src={s.orgLogoUrl} alt={s.orgName} width={40} height={40} style={{ display: 'block', borderRadius: 8, objectFit: 'contain' }} />
              </td>
            )}
            <td style={{ verticalAlign: 'middle' }}>
              <p style={{ margin: 0, fontSize: '13px', color: MUTED, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Brought to you by {s.orgName}</p>
              <p style={{ margin: '2px 0 0', fontSize: '19px', fontWeight: 700, color: accent }}>
                Your membership, {s.quarterLabel}
              </p>
            </td>
          </tr>
        </tbody>
      </table>
      <Body>
        What your {s.orgName} membership did for {s.companyName} last quarter, on the regional job board.
      </Body>
      {valueRows(s).length > 0 && <FactList rows={valueRows(s)} />}
      {valueLeadLines(s).map((line) => (
        <Body key={line}>{line}</Body>
      ))}
      {/* A link, not a second green button: the email keeps one primary action. */}
      <Body>
        {s.cta.line}{' '}
        <a href={withEmailUtm(s.cta.href, 'member_value_report')} style={{ color: accent, fontWeight: 700 }}>
          {s.cta.button} →
        </a>
      </Body>
      <Small>
        {s.sincePosted && valueCountsShown(s) ? 'Your first report: views and Apply clicks count from when each job was posted. ' : ''}
        Counts of people only, never names. A relocator or Dossier count under 10 is not shown.
      </Small>
    </div>
  )
}
