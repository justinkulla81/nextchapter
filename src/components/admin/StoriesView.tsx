import Link from 'next/link'
import { SubmitButton } from '@/components/ui/submit-button'
import { RebuildPlaybookForm } from './RebuildPlaybookForm'
import { setStoryStatus } from '@/app/support/admin/(portal)/stories/actions'
import { PLAYBOOK_MIN_STORIES, STAGE_LABEL, STORIES_ADDRESS, STORY_STAGES, stageLabel, storiesCount, themeLabel, detailLines, gmailLink, linkedInSearch, type Playbook, type PlaybookPoint } from '@/lib/stories/story-text'

export interface StoryRow {
  id: string
  stage: string
  title: string
  who: string
  story: string
  outcome: string | null
  industry: string | null
  details: unknown
  source: { personName: string | null; headline: string | null; employer: string | null; profileUrl: string | null; sourceUrl: string | null; rfcMessageId: string | null } | null
  themes: string[]
  dos: string[]
  donts: string[]
  status: string
  reviewReason: string | null
  createdAt: Date
}

const FIELD = 'rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-brand'

function Points({ heading, points, prefix = '' }: { heading: string; points: PlaybookPoint[]; prefix?: string }) {
  if (!points.length) return null
  return (
    <div>
      <h3 className="font-medium">{heading}</h3>
      <ul className="mt-2 space-y-3">
        {points.map((p) => (
          <li key={p.point} className="text-sm">
            <p className="font-medium">{prefix}{p.point} <span className="font-normal text-muted-foreground">({storiesCount(p.stories)})</span></p>
            <p className="mt-0.5 text-muted-foreground">{p.why}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Who told it. Collapsed, so sharing the screen while showing a story does not show a name. */
function Source({ source }: { source: NonNullable<StoryRow['source']> }) {
  const links = [
    source.sourceUrl && { href: source.sourceUrl, label: 'Open the post or article' },
    source.profileUrl ? { href: source.profileUrl, label: 'LinkedIn profile' } : source.personName && { href: linkedInSearch(source.personName, source.employer), label: 'Search LinkedIn for them' },
    source.rfcMessageId && { href: gmailLink(source.rfcMessageId), label: 'Your original email' },
  ].filter((l): l is { href: string; label: string } => !!l)
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted-foreground underline underline-offset-4">Private: who and where</summary>
      <p className="mt-2">{[source.personName, source.headline, source.employer].filter(Boolean).join(' · ') || 'No name was shown.'}</p>
      <p className="mt-1 flex flex-wrap gap-4">
        {links.map((l) => <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{l.label}</a>)}
      </p>
    </details>
  )
}

function Story({ row }: { row: StoryRow }) {
  return (
    <li className="rounded-md bg-background p-4">
      <p className="font-medium">{row.title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{[stageLabel(row.stage), row.industry, ...row.themes.map(themeLabel), `saved ${row.createdAt.toLocaleDateString('en-US', { timeZone: 'UTC' })}`].filter(Boolean).join(' · ')}</p>
      {row.reviewReason && <p className="mt-2 text-sm font-medium text-amber-900">{row.reviewReason}</p>}
      <p className="mt-2 text-sm">{row.who}. {row.story} {row.outcome}</p>
      {detailLines(row.details).length > 0 && (
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
          {detailLines(row.details).map(([label, text]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      )}
      {row.dos.length + row.donts.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {row.dos.map((d) => <li key={`do-${d}`}>{d}</li>)}
          {row.donts.map((d) => <li key={`dont-${d}`}>Don&apos;t {d}</li>)}
        </ul>
      )}
      {row.source && <Source source={row.source} />}
      <div className="mt-3 flex flex-wrap gap-2">
        {row.status === 'review' && (
          <form action={setStoryStatus.bind(null, row.id, 'ready')}>
            <SubmitButton size="sm" pendingLabel="Approving…" savedLabel="Approved">Approve story</SubmitButton>
          </form>
        )}
        <form action={setStoryStatus.bind(null, row.id, 'hidden')}>
          <SubmitButton size="sm" variant="outline" pendingLabel="Hiding…" savedLabel="Hidden">Hide story</SubmitButton>
        </form>
      </div>
    </li>
  )
}

export function StoriesView({ q, stage, theme, stories, matching, total, waiting, themeCounts, playbook }: {
  q: string
  stage: string | null
  theme: string
  stories: StoryRow[]
  matching: number
  total: number
  waiting: StoryRow[]
  themeCounts: { theme: string; n: number }[]
  playbook: { playbook: Playbook; storyCount: number; createdAt: Date } | null
}) {
  const filtered = !!(q || stage || theme)
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Career stories</h1>
        <p className="mt-1 text-muted-foreground">
          Email {STORIES_ADDRESS} a LinkedIn screenshot or an article where people talk about a layoff, a search, a new job or looking back.
          It is saved here within five minutes, in our words and without names. Who it was and the link are kept privately under each story, for admins only.
        </p>
      </div>

      {waiting.length > 0 && (
        <section className="space-y-3 rounded-lg bg-amber-50 p-4">
          <h2 className="text-lg font-semibold text-amber-950">Waiting for your look</h2>
          <p className="text-sm text-amber-900">These are not counted in the themes or advice until you approve them.</p>
          <ul className="space-y-3">{waiting.map((row) => <Story key={row.id} row={row} />)}</ul>
        </section>
      )}

      <section className="space-y-4 rounded-lg bg-sky-50 p-4">
        <div>
          <h2 className="text-lg font-semibold">Themes and advice</h2>
          {playbook && (
            <p className="mt-1 text-sm text-muted-foreground">
              From {storiesCount(playbook.storyCount)}, written {playbook.createdAt.toLocaleDateString('en-US', { timeZone: 'UTC' })}. These are hand-picked stories, not a survey: say &ldquo;people told us&rdquo;, not a percentage.
            </p>
          )}
        </div>
        {playbook && (
          <>
            <p className="text-sm">{playbook.playbook.overview}</p>
            <ul className="space-y-3">
              {playbook.playbook.themes.map((t) => (
                <li key={t.heading} className="text-sm">
                  <p className="font-medium">{t.heading} <span className="font-normal text-muted-foreground">({storiesCount(t.stories)})</span></p>
                  <p className="mt-0.5">{t.takeaway}</p>
                </li>
              ))}
            </ul>
            <div className="grid gap-6 md:grid-cols-2">
              <Points heading="What to do" points={playbook.playbook.dos} />
              <Points heading="What not to do" points={playbook.playbook.donts} prefix="Don't " />
            </div>
          </>
        )}
        {total >= PLAYBOOK_MIN_STORIES ? (
          <RebuildPlaybookForm first={!playbook} />
        ) : (
          <p className="text-sm">Themes and advice can be written once {PLAYBOOK_MIN_STORIES} stories are saved. There {total === 1 ? 'is' : 'are'} {total} so far.</p>
        )}
      </section>

      <section className="space-y-4 rounded-lg bg-muted/60 p-4">
        <h2 className="text-lg font-semibold">All stories</h2>
        <form action="/support/admin/stories" method="get" className="flex flex-wrap gap-2">
          <input type="search" name="q" defaultValue={q} aria-label="Search stories" placeholder="Search stories" className={`${FIELD} min-w-48 flex-1`} />
          {stage && <input type="hidden" name="stage" value={stage} />}
          <select name="theme" defaultValue={theme} aria-label="Theme" className={FIELD}>
            <option value="">All themes</option>
            {themeCounts.map((t) => <option key={t.theme} value={t.theme}>{themeLabel(t.theme)} ({t.n})</option>)}
          </select>
          <SubmitButton variant="outline" pendingLabel="Searching…">Search stories</SubmitButton>
        </form>
        <nav aria-label="Filter by stage" className="flex flex-wrap gap-2">
          {([null, ...STORY_STAGES] as const).map((s) => (
            <Link
              key={s ?? 'all'}
              href={`/support/admin/stories?${new URLSearchParams({ ...(q ? { q } : {}), ...(theme ? { theme } : {}), ...(s ? { stage: s } : {}) })}`}
              aria-current={stage === s ? 'true' : undefined}
              className={`rounded-md border px-3 py-1.5 text-sm ${stage === s ? 'border-foreground bg-background font-medium' : 'border-border hover:bg-background'}`}
            >
              {s ? STAGE_LABEL[s] : 'All'}
            </Link>
          ))}
        </nav>
        {stories.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {filtered ? 'No story matches. Try another word, or choose All and All themes.' : `No stories yet. Send one to ${STORIES_ADDRESS} to start.`}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">{matching > stories.length ? `Newest ${stories.length} of ${matching}. Search to narrow.` : storiesCount(matching)}</p>
            <ul className="space-y-3">{stories.map((row) => <Story key={row.id} row={row} />)}</ul>
          </>
        )}
      </section>
    </div>
  )
}
