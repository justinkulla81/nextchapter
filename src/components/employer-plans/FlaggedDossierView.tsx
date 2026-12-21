// A flagged applicant's Dossier, as the member employer sees it from its signed link: only what the person shares with employers
// (their name, latest title, years, place, approved summary, LinkedIn) and the job they applied to in the employer's own system.
// Used by the page and the dev preview.

export interface FlaggedDossierViewProps {
  name: string
  jobTitle: string
  companyName: string
  appliedAt: string
  title: string | null
  years: number | null
  place: string | null
  summary: string | null
  linkedInUrl: string | null
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function FlaggedDossierView({ d, org }: { d: FlaggedDossierViewProps; org: string }) {
  const facts = [d.title, d.years ? `${d.years} years’ experience` : null, d.place].filter(Boolean)
  return (
    <article className="space-y-5" aria-labelledby="dossier-name">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Applied to {d.jobTitle} at {d.companyName} in your system on {day(d.appliedAt)}, from {org}&apos;s job board
        </p>
        <h1 id="dossier-name" className="text-2xl font-semibold tracking-tight">{d.name}</h1>
        {facts.length > 0 && <p className="text-sm">{facts.join(' · ')}</p>}
      </div>
      {d.summary ? (
        <section className="space-y-1">
          <h2 className="text-sm font-semibold">In their words</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed">{d.summary}</p>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">They haven&apos;t written a summary yet.</p>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        {d.linkedInUrl && (
          <a href={d.linkedInUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4">
            LinkedIn profile
          </a>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {d.name.split(' ')[0]} chose to share this with {d.companyName} only. Find their application in your own system under {d.jobTitle}. They hear that you opened it, nothing more.
      </p>
    </article>
  )
}
