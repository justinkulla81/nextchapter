import 'server-only'
import { prisma } from '@/lib/prisma'
import { createAdminClient } from '@/lib/supabase/admin'
import { captureServerEvent } from '@/lib/posthog/server'
import { sendCareerApplicationEmail } from '@/lib/email/send-career-application'

// NextChapter as an employer (owner decision, 2026-12-30). A person who applies to work here is also a member, so the two sides are kept
// apart: hiring reads CareerApplication and nothing else (what the person sent), and the member's job-search record is closed to hiring.
// docs/hiring/hiring-wall.md; src/test/hiring-wall.test.ts keeps both true.

/** Has this member applied to work at NextChapter? A draft that was never sent does not count. */
export async function isNextChapterApplicant(candidateId: string): Promise<boolean> {
  return !!(await prisma.careerApplication.findFirst({ where: { candidateId, awaitingAccountSince: null }, select: { id: true } }))
}

/** Sends one waiting application to the hiring team. Claimed first, so it goes once. */
export async function sendWaitingApplication(id: string, candidateId: string): Promise<boolean> {
  const claimed = await prisma.careerApplication.updateMany({ where: { id, awaitingAccountSince: { not: null } }, data: { awaitingAccountSince: null, candidateId } })
  if (claimed.count !== 1) return false
  const app = await prisma.careerApplication.findUniqueOrThrow({
    where: { id },
    select: { fullName: true, email: true, roleSlug: true, roleTitle: true, note: true, fileName: true, filePath: true },
  })
  captureServerEvent(candidateId, 'career_application_sent', { applicationId: id, roleSlug: app.roleSlug, roleTitle: app.roleTitle })
  // The application is on the hiring page from here on. The owner is emailed about every one, with or without the file.
  const file = await createAdminClient()
    .storage.from('resumes')
    .download(app.filePath)
    .then(async ({ data }) => (data ? Buffer.from(await data.arrayBuffer()) : null))
    .catch(() => null)
  await sendCareerApplicationEmail({ ...app, file })
  return true
}

/** Called when a member's registration completes: whatever they were applying for goes out. */
export async function sendWaitingApplicationsFor(candidateId: string): Promise<void> {
  const waiting = await prisma.careerApplication.findMany({ where: { candidateId, awaitingAccountSince: { not: null } }, take: 5, select: { id: true } })
  for (const { id } of waiting) await sendWaitingApplication(id, candidateId)
}
