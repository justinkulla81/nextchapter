import { H2 } from '@/components/marketing/refresh/styles'

/** What the free first step gives you, as a sample: the grade, the reason and the first fixes. The page's button is in the hero. */
export function HomeScoreSample() {
  return (
    <section aria-labelledby="home-score-heading" className="py-16">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 lg:grid-cols-2 lg:gap-14">
        <div className="text-center lg:text-left">
          <h2 id="home-score-heading" className={H2}>Start with how employers read you</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground lg:mx-0">
            Add your résumé and see your hireability score: the grade, the reason for it and what to fix first. Your weekly plan starts from there.
          </p>
        </div>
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
      </div>
    </section>
  )
}
