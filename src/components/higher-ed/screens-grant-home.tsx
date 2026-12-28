// Home for an organization that runs a state grant (src/lib/workforce/grant-home.ts; owner brief, 2026-12-24, One Louisville
// first). HubHome hands it the Needs-you items it already built and everything else it shows, which goes under "More". Reads:
// the grant's progress through loadGrantProgram, the same held read as Reports › State grant report (10 minutes per organization
// and period, shared with the report and its CSV and PDF), streamed in so the rest of the page does not wait for it.

import { Suspense, type ReactNode } from 'react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { orgBasePath } from '@/lib/higher-ed/workspaces'
import type { NeedsItem } from '@/components/partners/PortalHome'
import { GrantHomeView, GrantProgress } from '@/components/workforce/GrantHomeView'
import type { GrantProgramConfig } from '@/lib/workforce/grant-config'
import { loadGrantProgram } from '@/lib/workforce/grant-program-data'
import { grantDraftPdfHref, grantHomePrimary, grantReportHref, nextGrantReport, type NextGrantReport } from '@/lib/workforce/grant-home'

async function ProgressLoader({ ctx, cfg, next, reportHref, reportLink, now }: { ctx: WorkspaceContext; cfg: GrantProgramConfig; next: NextGrantReport; reportHref: string; reportLink: boolean; now: Date }) {
  const report = await loadGrantProgram(ctx.institution, cfg, next.period, now).catch((e) => {
    console.error('[grant-home] progress', e)
    return null
  })
  return <GrantProgress report={report} name={cfg.name} start={cfg.start} reportHref={reportHref} institutionId={ctx.institution.id} now={now} reportLink={reportLink} />
}

export function GrantHome({ ctx, cfg, needs, intro, more, now = new Date() }: { ctx: WorkspaceContext; cfg: GrantProgramConfig; needs: NeedsItem[]; intro: ReactNode; more: ReactNode; now?: Date }) {
  const next = nextGrantReport(cfg, now)
  const reportHref = grantReportHref(`${orgBasePath(ctx.institution.slug, ctx.institution.orgType)}/reports`, next.period.key)
  const primary = grantHomePrimary(needs, reportHref)
  // When nothing needs her the primary action is the report itself, so the progress part does not repeat the link.
  const reportLink = primary.key !== 'open_grant_report'
  return (
    <GrantHomeView
      institutionId={ctx.institution.id}
      intro={intro}
      primary={primary}
      progress={
        <Suspense fallback={<GrantProgress report="loading" name={cfg.name} start={cfg.start} reportHref={reportHref} institutionId={ctx.institution.id} now={now} reportLink={reportLink} />}>
          <ProgressLoader ctx={ctx} cfg={cfg} next={next} reportHref={reportHref} reportLink={reportLink} now={now} />
        </Suspense>
      }
      needs={needs}
      next={next}
      pdfHref={grantDraftPdfHref(ctx.institution.slug, next.period.key)}
      sample={ctx.institution.isDemo}
      more={more}
      moreLabel="More: your region, this week, layoffs and participation"
    />
  )
}
