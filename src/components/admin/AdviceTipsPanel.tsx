import { prisma } from '@/lib/prisma'
import { SubmitButton } from '@/components/ui/submit-button'
import { sendableTipWhere } from '@/lib/advice/advice-inbox'
import { ADVICE_ADDRESS, ADVICE_TOPIC_PREFIX, TREND_MAX_AGE_DAYS, sourceFromNote, sourceLabel, tipHasLink } from '@/lib/advice/advice-text'
import { setAdviceTipStatus } from '@/app/support/admin/(portal)/digest/actions'
import { AdviceTipEditForm, CheckAdviceInboxForm } from './AdviceTipForms'

// Tips from advice@ on the Market Pulse page: what waits for the owner's OK first (warm), then the queue that goes out one a
// Tuesday in the candidate Market Update (blue), then what went out (grey). Three small reads, at most 20 narrow rows each.

const SELECT = { id: true, title: true, summary: true, url: true, suggestedAction: true, discoveryTopic: true, createdAt: true, sentAt: true } as const
type TipRow = { id: string; title: string | null; summary: string | null; url: string; suggestedAction: string | null; discoveryTopic: string | null; createdAt: Date; sentAt: Date | null }

function reasonOf(note: string | null) {
  return note?.split('\n').slice(1).join(' ').trim() || null
}

function Tip({ row, label, actions }: { row: TipRow; label?: string; actions?: React.ReactNode }) {
  const dated = row.discoveryTopic?.endsWith('trend')
  return (
    <li className="rounded-md bg-background p-3">
      <p className="text-sm font-medium">
        {label && <span className="mr-2 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">{label}</span>}
        {row.title || '(no headline yet)'}
      </p>
      {row.summary && <p className="mt-1 text-sm">{row.summary}</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        {sourceLabel(sourceFromNote(row.suggestedAction))}
        {dated && ` · dated: goes out within ${TREND_MAX_AGE_DAYS} days of ${row.createdAt.toLocaleDateString()} or not at all`}
        {tipHasLink(row.url) && (
          <>
            {' · '}
            <a href={row.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">source</a>
          </>
        )}
        {reasonOf(row.suggestedAction) && ` · ${reasonOf(row.suggestedAction)}`}
      </p>
      {actions}
    </li>
  )
}

function TipActions({ row, approve }: { row: TipRow; approve: boolean }) {
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        {approve && (
          <form action={setAdviceTipStatus.bind(null, row.id, 'reviewed')}>
            <SubmitButton size="sm" pendingLabel="Approving…" savedLabel="Approved" disabled={!row.summary} title={row.summary ? undefined : 'Write the tip first (Edit the tip), then approve it.'}>
              Approve for candidates
            </SubmitButton>
          </form>
        )}
        <form action={setAdviceTipStatus.bind(null, row.id, 'dismissed')}>
          <SubmitButton size="sm" variant="outline" pendingLabel="Dismissing…" savedLabel="Dismissed">Dismiss</SubmitButton>
        </form>
      </div>
      {approve && !row.summary && <p className="mt-1 text-xs text-muted-foreground">This one has no tip text yet: write it under Edit the tip to approve it.</p>}
      <AdviceTipEditForm id={row.id} headline={row.title ?? ''} tip={row.summary ?? ''} />
    </div>
  )
}

export async function AdviceTipsPanel() {
  const fromAdvice = { discoveryTopic: { startsWith: ADVICE_TOPIC_PREFIX } }
  const [waiting, queued, sent] = await Promise.all([
    prisma.researchLibraryItem.findMany({ where: { ...fromAdvice, needsReview: true, status: 'new' }, orderBy: { createdAt: 'asc' }, take: 20, select: SELECT }),
    prisma.researchLibraryItem.findMany({ where: sendableTipWhere(), orderBy: { createdAt: 'asc' }, take: 20, select: SELECT }),
    prisma.researchLibraryItem.findMany({ where: { ...fromAdvice, sentAt: { not: null } }, orderBy: { sentAt: 'desc' }, take: 5, select: SELECT }),
  ])

  return (
    <section id="advice-tips" className="space-y-4 rounded-lg border border-border p-4">
      <div>
        <h2 className="text-lg font-semibold">Job search tips from advice@</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Email {ADVICE_ADDRESS} a LinkedIn screenshot, a recruiter&apos;s email or an article. Each one is read within five minutes and turned into
          up to three tips in our words, without anyone&apos;s name. One tip goes out in each Tuesday candidate Market Update, oldest first.
        </p>
        <div className="mt-3">
          <CheckAdviceInboxForm />
        </div>
      </div>

      {waiting.length > 0 && (
        <div className="rounded-md bg-amber-50 p-3">
          <h3 className="text-sm font-semibold text-amber-900">Waiting for your OK ({waiting.length})</h3>
          <ul className="mt-2 space-y-2">
            {waiting.map((row) => (
              <Tip key={row.id} row={row} actions={<TipActions row={row} approve />} />
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-md bg-sky-50 p-3">
        <h3 className="text-sm font-semibold text-sky-900">Queued for candidates ({queued.length})</h3>
        {queued.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Nothing queued. Tuesday&apos;s email goes out without a tip until you send one to advice@.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {queued.map((row, i) => (
              <Tip key={row.id} row={row} label={i === 0 ? 'Next Tuesday' : undefined} actions={<TipActions row={row} approve={false} />} />
            ))}
          </ul>
        )}
      </div>

      {sent.length > 0 && (
        <div className="rounded-md bg-muted p-3">
          <h3 className="text-sm font-semibold">Sent</h3>
          <ul className="mt-2 space-y-2">
            {sent.map((row) => (
              <Tip key={row.id} row={row} label={row.sentAt ? `Sent ${row.sentAt.toLocaleDateString()}` : undefined} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
