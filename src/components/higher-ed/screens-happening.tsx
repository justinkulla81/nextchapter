import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import { listOrgFeed } from '@/lib/notifications/org-notifications'
import { setupTodoSummary } from '@/lib/notifications/setup-todos-hook'
import { isOrgFeedFilter } from '@/lib/notifications/org-feed-kinds'
import { OrgFeedView } from '@/components/org-feed/OrgFeedView'

// Talent Hub › What's happening (src/lib/notifications/org-notifications.ts): the organization's feed. The latest 100 items,
// then the client polls for what is new while the tab is visible.
export async function HubHappening({ ctx, searchParams }: { ctx: WorkspaceContext; searchParams: { show?: string }; base: string }) {
  const base = orgBasePath(ctx.institution.slug, ctx.institution.orgType)
  const [initial, todos] = await Promise.all([
    listOrgFeed(ctx.institution.id, base, { take: 100 }),
    setupTodoSummary(ctx.institution.id).catch(() => null),
  ])
  return (
    <OrgFeedView
      slug={ctx.institution.slug}
      institutionId={ctx.institution.id}
      initial={initial}
      setupTodos={todos ? { count: todos.count, href: `${base}${todos.href}` } : null}
      initialFilter={isOrgFeedFilter(searchParams.show) ? searchParams.show : 'all'}
    />
  )
}
