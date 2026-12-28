// Admin › Export your data: every file the organization can take with it, in one place. Each link downloads a CSV from
// /i/<slug>/export/<kind> (the route gates the plan, audits the download and sends org_export_downloaded).

import { Download } from 'lucide-react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { ORG_EXPORT_KINDS, ORG_EXPORT_LABELS } from '@/lib/higher-ed/org-exports'
import { blockedExport, lockedReason, planChangeMailto } from '@/lib/plans/entitlements'
import { orgBasePath, orgKindOf } from '@/lib/higher-ed/workspaces'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = { ctx: WorkspaceContext; base: string; searchParams: Record<string, string | undefined> }

type Item = { kind: string; title: string; what: string; href: string; gated: boolean }

// Files that already have their own page keep it; they are listed here so nothing is missing from the one place.
function otherFiles(slug: string, kind: 'college' | 'workforce'): Item[] {
  const items: Item[] =
    kind === 'college'
      ? [
          { kind: 'updates', title: 'CRM updates', what: 'Employer, title and transition updates to import into your CRM.', href: `/i/${slug}/export/updates`, gated: true },
          { kind: 'suppression', title: 'Do-not-solicit list', what: 'People in a job transition who should not get a giving ask.', href: `/i/${slug}/export/suppression`, gated: true },
          { kind: 'programs', title: 'Programs vs. market', what: 'Every major against the job market of the field it leads to.', href: `/i/${slug}/export/programs`, gated: true },
        ]
      : [{ kind: 'etpl', title: 'Eligible training list', what: 'Your programs with enrollment, completion and placement rates.', href: `/i/${slug}/export/etpl`, gated: true }]
  return items
}

export async function AdminExports({ ctx }: Props) {
  const slug = ctx.institution.slug
  if (ctx.units?.length) return <p className="text-sm text-muted-foreground">These files cover the whole organization. Ask your organization admin to download them.</p>
  const kind = orgKindOf(ctx.institution.orgType)
  const items: Item[] = [
    ...ORG_EXPORT_KINDS.map((k) => ({ kind: k, ...ORG_EXPORT_LABELS[k], href: `/i/${slug}/export/${k}`, gated: true })),
    ...otherFiles(slug, kind),
  ]
  const locked = blockedExport('sign-ups', ctx.institution.plan)
  const layoffPage = `${orgBasePath(slug, ctx.institution.orgType)}/${kind === 'workforce' ? 'workforce-hub' : 'admin'}/layoffdata`

  return (
    <div className="space-y-6">
      <div className="max-w-3xl space-y-1">
        <h2 className="text-lg font-semibold">Export your data</h2>
        <p className="text-sm text-muted-foreground">
          Everything your organization owns, one spreadsheet each. Members&apos; private choices are kept: a detail they chose not to share stays blank. Each download is logged in Activity.
        </p>
      </div>

      {locked && (
        <p className="max-w-3xl text-sm">
          {lockedReason(locked)}{' '}
          <a className="underline" href={planChangeMailto(locked, slug)}>
            Ask to switch on the paid plan
          </a>
        </p>
      )}

      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {items.map((item) => {
          const blocked = item.gated ? blockedExport(item.kind, ctx.institution.plan) : null
          return (
            <li key={item.kind} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-2xl">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.what}</p>
              </div>
              {blocked ? (
                <p className="text-sm text-muted-foreground">On the paid plan</p>
              ) : (
                <a href={item.href} download className={cn(buttonVariants({ variant: 'outline' }), 'gap-2 shrink-0')} aria-label={`Download ${item.title.toLowerCase()} as CSV`}>
                  <Download className="size-4" aria-hidden="true" />
                  Download CSV
                </a>
              )}
            </li>
          )
        })}
      </ul>

      <p className="text-sm text-muted-foreground">
        Layoff notices for your region download from the <a className="underline" href={layoffPage}>Layoff data feed</a>, where you choose the area and format.
      </p>
    </div>
  )
}
