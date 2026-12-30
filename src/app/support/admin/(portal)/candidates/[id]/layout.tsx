import { cookies } from 'next/headers'
import { requireAdmin } from '@/lib/admin/auth'
import { isNextChapterApplicant } from '@/lib/careers/hiring-wall'
import { supportViewCookie } from '@/lib/careers/support-view'
import { HiringWallGate } from '@/components/admin/HiringWallGate'

/** A member who applied to work at NextChapter: their job-search record opens for support, with a logged reason, never for hiring. */
export default async function CandidateRecordLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  await requireAdmin()
  const { id } = await params
  if (!(await isNextChapterApplicant(id)) || (await cookies()).get(supportViewCookie(id))) return children
  return <HiringWallGate candidateId={id} />
}
