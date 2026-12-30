/** What the hireability score looks like, as a sample: the grade, the reason and the first fixes (home page and the page where it starts). */
export function ScoreSampleCard() {
  return (
    <figure className="mx-auto w-full max-w-lg">
      <div className="rounded-3xl border border-border bg-white p-6 shadow-lg sm:p-8">
        <p className="text-sm font-semibold text-muted-foreground">Your hireability score</p>
        <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
          <span className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-tint-sky font-display text-5xl font-semibold text-ink">B</span>
          <p className="font-display text-xl leading-snug font-semibold text-ink">Most employers will read you as a fit. A few fixes would get you more callbacks.</p>
        </div>
        <p className="mt-6 text-sm font-semibold text-ink">Fix these first</p>
        <ul className="mt-2 space-y-2 text-base text-muted-foreground">
          <li>Put a number on what you did in your last two jobs.</li>
          <li>Name the three tools most of your target jobs ask for.</li>
        </ul>
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">Sample score</figcaption>
    </figure>
  )
}
