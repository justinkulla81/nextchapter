import 'server-only'
import { prisma } from '@/lib/prisma'
import { getAreaCatalog } from '@/lib/careers/local-pay-server'
import { resolveArea } from '@/lib/careers/area'
import { isMissingTable } from '@/lib/newcomers/store'
import { ActionLink } from '@/components/candidate/ActionLink'

// One card on the Relocation planner for a member of a workforce or economic development organization that has a published
// welcome page: it links to that page with the member's own city already chosen. It adds no section of its own and shows only
// for those members (candidate-redesign: placed where there is room, under the planner's tabs).
//
// Data use: at most 5 narrow membership rows and one count per organization (at most 5), only on the planner page.
export async function NewcomerWelcomeCard({ candidateId }: { candidateId: string }) {
  const orgs = await prisma.institutionMember
    .findMany({
      where: { candidateId, status: { in: ['CLAIMED', 'ACTIVE'] }, institution: { orgType: { not: 'COLLEGE' } } },
      select: { institution: { select: { id: true, slug: true, name: true, programBrandName: true } } },
      take: 5,
    })
    .catch(() => [])
  if (!orgs.length) return null
  let found: (typeof orgs)[number]['institution'] | null = null
  for (const o of orgs) {
    try {
      const n = await prisma.newcomerResource.count({ where: { institutionId: o.institution.id, active: true } })
      if (n > 0) {
        found = o.institution
        break
      }
    } catch (err) {
      if (isMissingTable(err)) return null
      throw err
    }
  }
  if (!found) return null
  const profile = await prisma.candidateProfile.findUnique({ where: { id: candidateId }, select: { currentCity: true, currentState: true } })
  const area = resolveArea({ city: profile?.currentCity, state: profile?.currentState }, await getAreaCatalog())
  const from = area.metro?.code && /^\d{5}$/.test(area.metro.code) ? area.metro.code : null
  const name = found.programBrandName ?? found.name
  return (
    <section aria-label={`Moving with ${name}`} className="flex flex-col gap-3 rounded-2xl border border-border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold text-ink">Thinking of moving? {name} can help</p>
        <p className="text-sm text-muted-foreground">Resources for newcomers you may qualify for, costs next to {area.metro?.name ? area.metro.name.replace(/ (Metro|Micro) Area$/, '') : 'where you live now'}, and a person to talk to.</p>
      </div>
      <ActionLink
        href={`/i/${found.slug}/newcomers${from ? `?from=${from}` : ''}`}
        kind="secondary"
        event="newcomer_welcome_card_clicked"
        props={{ orgId: found.id, fromCbsa: from }}
      >
        See the welcome page
      </ActionLink>
    </section>
  )
}
