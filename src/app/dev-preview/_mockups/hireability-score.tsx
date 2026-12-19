import { HireabilityScoreNote } from '@/components/dashboard/HireabilityScoreNote'

// The hireability flow's first login: the score card in the place of today's note (sample data).
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="space-y-1.5">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Hello, Dana</p>
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">NextChapter&apos;s goal is to get you a job. Let&apos;s go!</h1>
      </header>
      {children}
      <div className="grid gap-6 lg:grid-cols-3">
        {['Jobs', 'Network', 'Learn'].map((t) => (
          <div key={t} className="h-40 rounded-xl border border-border p-4 text-sm text-muted-foreground">{t}</div>
        ))}
      </div>
    </div>
  )
}

export function HireabilityScoreC() {
  return <Frame><HireabilityScoreNote grade="C" fixHref="#" questionsHref="#" /></Frame>
}
export function HireabilityScorePending() {
  return <Frame><HireabilityScoreNote grade={null} fixHref="#" questionsHref="#" /></Frame>
}
