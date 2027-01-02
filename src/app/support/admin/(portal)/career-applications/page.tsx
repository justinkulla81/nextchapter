import { requireAdmin } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'

const SHOWN = 200

/**
 * Applications to work at NextChapter, newest first, with the résumé. Each one is also emailed to the owner. From 2026-10-29 to 12-30 that
 * email went to careers@, which bounced, and 13 applications were saved with nowhere to see them.
 * This is the hiring side: it shows what the person sent and never their member record (src/lib/careers/hiring-wall.ts).
 */
export default async function CareerApplicationsPage() {
  await requireAdmin()

  const [applications, unfinished] = await Promise.all([
    prisma.careerApplication.findMany({
    where: { awaitingAccountSince: null },
    orderBy: { createdAt: 'desc' },
    take: SHOWN,
    select: { id: true, createdAt: true, fullName: true, email: true, roleTitle: true, note: true, filePath: true, fileName: true },
    }),
    prisma.careerApplication.count({ where: { awaitingAccountSince: { not: null } } }),
  ])
  const { data: links } = applications.length
    ? await createAdminClient().storage.from('resumes').createSignedUrls(applications.map((a) => a.filePath), 60 * 60)
    : { data: [] }
  const urlByPath = new Map((links ?? []).flatMap((l) => (l.path && l.signedUrl ? [[l.path, l.signedUrl] as const] : [])))

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">NextChapter job applications</h1>
        <p className="mt-1 text-muted-foreground">People who applied to work here, newest first. Résumé links work for an hour; reload the page for new ones.</p>
        {unfinished > 0 && <p className="mt-1 text-sm text-muted-foreground">{unfinished} more started an application and have not finished creating their account.</p>}
      </div>
      {applications.length === 0 ? (
        <p className="text-sm text-muted-foreground">No applications yet.</p>
      ) : (
        <ul className="space-y-4">
          {applications.map((a) => {
            const resume = urlByPath.get(a.filePath)
            return (
              <li key={a.id} className="space-y-2 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">{a.fullName ?? a.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {a.createdAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })}
                  </p>
                </div>
                <p className="text-sm">{a.roleTitle}</p>
                {a.note && <p className="whitespace-pre-line text-sm text-muted-foreground">{a.note}</p>}
                <p className="flex flex-wrap gap-4 text-sm">
                  <a href={`mailto:${a.email}`} className="underline underline-offset-4">{a.email}</a>
                  {resume ? (
                    <a href={resume} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open résumé ({a.fileName})</a>
                  ) : (
                    <span className="text-muted-foreground">The résumé file could not be loaded. Reload the page to try again.</span>
                  )}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
