import { Disclosure } from '@/components/organizations/AudienceShell'
import { COLLEGE_INTEGRATIONS, fullName } from '@/lib/marketing/college-integrations'
import { RefreshSection } from './refresh/parts'

// The systems list on https://launchyournextchapter.com/for-colleges/integrations: one row a system, opened for the detail.
export function CollegeIntegrationsList() {
  return (
    <RefreshSection id="systems" title="Systems we connect to">
      <ul className="grid items-start gap-3 md:grid-cols-2">
        {COLLEGE_INTEGRATIONS.map((i) => (
          <li key={i.key}>
            <Disclosure title={fullName(i)}>
              <dl className="space-y-3 text-base leading-relaxed">
                {[
                  { term: 'Kind of system', text: i.kind },
                  { term: 'Comes in', text: i.reads },
                  { term: 'Goes back', text: i.writes ?? `Nothing. NextChapter reads from ${i.name} and writes nothing to it.` },
                  { term: 'To connect', text: i.connect },
                ].map((d) => (
                  <div key={d.term}>
                    <dt className="font-semibold text-ink">{d.term}</dt>
                    <dd className="text-muted-foreground">{d.text}</dd>
                  </div>
                ))}
              </dl>
            </Disclosure>
          </li>
        ))}
      </ul>
    </RefreshSection>
  )
}
