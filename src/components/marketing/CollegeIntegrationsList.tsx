import { AudienceSection } from '@/components/organizations/AudienceShell'
import { COLLEGE_INTEGRATIONS, fullName } from '@/lib/marketing/college-integrations'

// The systems list on https://launchyournextchapter.com/for-colleges/integrations (the page's proof section).
export function CollegeIntegrationsList() {
  return (
    <AudienceSection id="systems" title="Systems we connect to">
      <p className="mb-6 max-w-2xl text-base leading-relaxed text-muted-foreground">
        Each connection syncs every night, and your administrator can run it at any time. Joining NextChapter stays each alum’s own choice: a sync adds people to your roster, it
        does not sign anyone up.
      </p>
      <ul className="grid gap-4 md:grid-cols-2">
        {COLLEGE_INTEGRATIONS.map((i) => (
          <li key={i.key} className="rounded-2xl border border-border bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{i.kind}</p>
            <h3 className="mt-1 text-lg font-semibold text-ink">
              {fullName(i)}
            </h3>
            <dl className="mt-3 space-y-2 text-sm leading-relaxed">
              <div>
                <dt className="font-semibold text-ink">Comes in</dt>
                <dd className="text-muted-foreground">{i.reads}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Goes back</dt>
                <dd className="text-muted-foreground">{i.writes ?? `Nothing. NextChapter reads from ${i.name} and writes nothing to it.`}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">To connect</dt>
                <dd className="text-muted-foreground">{i.connect}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </AudienceSection>
  )
}
