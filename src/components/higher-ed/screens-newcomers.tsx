import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { prisma } from '@/lib/prisma'
import { mainOrigin } from '@/lib/org-hosts'
import { listNewcomerItems, newcomerSuggestions, openIntroRequests } from '@/lib/newcomers/store'
import { CopyButton } from '@/components/ui/copy-button'
import { answersLine, readAnswers, replyStatus } from '@/lib/newcomers/core'
import {
  addNewcomerItemAction, addNewcomerSuggestionsAction, answerIntroRequestAction, importNewcomerCsvAction, moveNewcomerItemAction,
  removeNewcomerItemAction, setNewcomerItemActiveAction, updateNewcomerItemAction,
} from '@/app/i/[slug]/(portal)/newcomer-actions'
import { IntroRequestRow, NewcomerListEditor, type NewcomerActions } from './NewcomerForms'
import { readLinkChecks } from '@/lib/newcomers/link-check'
import { heldFeatureOn } from '@/lib/workforce/held-features'

type Props = { ctx: WorkspaceContext; searchParams: object; base: string }

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// Talent Hub › Newcomer welcome (owner, 2026-12-21): the movers' introduction requests to answer first (warm), then the list of
// incentives and resources the welcome page shows (add, edit, reorder, show or hide, import, suggestions from our data).
export async function HubNewcomers({ ctx }: Props) {
  const slug = ctx.institution.slug
  const orgId = ctx.institution.id
  const [{ items, ready }, requests, inst] = await Promise.all([
    listNewcomerItems(orgId),
    openIntroRequests(orgId),
    prisma.institution.findUnique({ where: { id: orgId }, select: { id: true, profile: true, enabledFeatures: true } }),
  ])
  const suggestions = ready && inst ? await newcomerSuggestions(inst, items).catch(() => []) : []
  const pageUrl = `${mainOrigin()}/i/${slug}/newcomers`
  const canEdit = !ctx.readOnly
  const actions: NewcomerActions = {
    add: addNewcomerItemAction.bind(null, slug),
    update: updateNewcomerItemAction.bind(null, slug),
    setActive: setNewcomerItemActiveAction.bind(null, slug),
    move: moveNewcomerItemAction.bind(null, slug),
    remove: removeNewcomerItemAction.bind(null, slug),
    importCsv: importNewcomerCsvAction.bind(null, slug),
    suggest: addNewcomerSuggestionsAction.bind(null, slug),
    answer: answerIntroRequestAction.bind(null, slug),
  }
  const orgName = ctx.institution.programBrandName ?? ctx.institution.name
  const now = new Date()
  const overdue = requests.filter((r) => replyStatus(r.replyBy ?? null, now)?.overdue).length
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Newcomer welcome</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          The page you send people who are thinking of moving here: the resources for newcomers you turn on below, what it costs to live here next to their
          city, and a way to ask {orgName} for an introduction.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline underline-offset-4">
            {pageUrl}
          </a>
          <CopyButton text={pageUrl} />
        </div>
      </div>

      {!ready && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Newcomer welcome is being switched on for your organization. The list and requests appear here within the day.
        </p>
      )}

      <section id="intro-requests" aria-labelledby="intro-h" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
        <h3 id="intro-h" className="font-semibold">
          Requests to answer{requests.length ? ` (${requests.length}${overdue ? `, ${overdue} overdue` : ''})` : ''}
        </h3>
        {requests.length === 0 ? (
          <p className="text-sm text-muted-foreground">None waiting. Introductions and applications from your welcome page show here, each with a reply target of one business day.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {requests.map((r) => (
              <IntroRequestRow key={r.id} r={{ ...r, createdAt: day.format(r.createdAt), answers: answersLine(readAnswers(r.answers)), remote: r.track === 'remote', due: replyStatus(r.replyBy ?? null, now) }} orgName={orgName} actions={actions} canEdit={canEdit} orgId={orgId} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="list-h" className="space-y-2">
        <h3 id="list-h" className="font-semibold">
          Resources for newcomers
        </h3>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Nothing shows on your welcome page until you turn it on. Suggestions come from programs we track for your region, each with its own page; check it
          before you show it.
        </p>
        <p className="max-w-2xl text-xs text-muted-foreground">We check each shown item&apos;s link once a month and add a to-do when one may be broken. Nothing is hidden for you.</p>
        <NewcomerListEditor
          items={items}
          suggestions={suggestions.length}
          canEdit={canEdit && ready}
          orgId={orgId}
          actions={actions}
          applyThrough={heldFeatureOn(inst?.enabledFeatures, 'newcomerApplyThrough')}
          linkChecks={readLinkChecks(inst?.enabledFeatures)}
        />
      </section>
    </div>
  )
}
