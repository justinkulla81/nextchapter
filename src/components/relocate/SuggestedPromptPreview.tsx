import { promptCopy, SAMPLE_MATCH, type SuggestedLine } from '@/lib/regions/relocation-prompt'
import { cn } from '@/lib/utils'

// What an organization sees of "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts) in its Campaign report: the four
// counts on their own (each under 10 withheld, no one named), and a picture of the Home note a job seeker gets, for a sample member.
// Nothing here is a link: the preview cannot be pressed.
export function SuggestedSectionView({ title, note, lines, sample, orgName, town, regionName, open = false }: {
  title: string
  note: string
  lines: SuggestedLine[]
  sample: boolean
  orgName: string
  town: string | null
  regionName: string | null
  /** The preview starts open (the dev preview's screenshot). */
  open?: boolean
}) {
  const copy = promptCopy({ ...SAMPLE_MATCH, orgName, town: town ?? SAMPLE_MATCH.town, regionName: regionName ?? SAMPLE_MATCH.regionName }, 'home')
  return (
    <section aria-labelledby="camp-suggested" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="camp-suggested" className="text-base font-semibold">{title}</h3>
        {sample && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Sample</span>}
      </div>
      <p className="max-w-2xl text-sm text-muted-foreground">{note}</p>
      <ul className="grid gap-3 sm:grid-cols-4">
        {lines.map((l) => (
          <li key={l.key} className="space-y-1 rounded-lg border border-border bg-card p-4">
            <p className="text-2xl font-semibold tabular-nums">{l.text}</p>
            <p className="text-sm font-medium">{l.label}</p>
            <p className="text-xs text-muted-foreground">{l.note}</p>
          </li>
        ))}
      </ul>
      <details open={open} className="rounded-lg border border-border bg-card p-4 print:hidden">
        <summary className="cursor-pointer text-sm font-medium">What a job seeker sees</summary>
        <div className="space-y-3 pt-3">
          <p className="text-xs text-muted-foreground">
            A sample member: works in finance in Chicago and said they would move for the right role. It appears as their one note on Home, and at most once a week in their Tuesday email.
          </p>
          <SuggestedNotePicture title={copy.title} why={copy.why} startLabel={copy.startLabel} notInterested={copy.notInterestedLabel} />
        </div>
      </details>
    </section>
  )
}

/** The Home note as a picture: the same look, no actions. */
export function SuggestedNotePicture({ title, why, startLabel, notInterested, className }: { title: string; why: string; startLabel: string; notInterested: string; className?: string }) {
  return (
    <div aria-hidden className={cn('space-y-3 rounded-2xl border border-paper-edge bg-paper p-5', className)}>
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Today&apos;s note</p>
      <p className="font-display text-xl leading-tight font-semibold tracking-tight text-ink">{title}</p>
      <p className="text-sm text-ink">
        <span className="font-semibold">Why it matters:</span> {why}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="inline-flex h-10 items-center rounded-full bg-action px-6 text-sm font-semibold text-action-foreground">{startLabel}</span>
        <span className="text-sm font-medium text-brand underline underline-offset-4">Not now</span>
        <span className="text-sm font-medium text-brand underline underline-offset-4">{notInterested}</span>
      </div>
    </div>
  )
}
