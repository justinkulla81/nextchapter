import { ScoreSampleCard } from '@/components/marketing/refresh/ScoreSampleCard'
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
        <ScoreSampleCard />
      </div>
    </section>
  )
}
