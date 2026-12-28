import type { ReactNode } from 'react'
import type { WorkspaceContext } from '@/lib/higher-ed/access'
import { inviteSetupFor } from '@/lib/workforce/invite-setup-data'
import type { InviteStepKey } from '@/lib/workforce/invite-setup'
import {
  finishInviteSetup, invitePartnerColleague, inviteCompanyColleague, markInviteStep, savePartnerArea, savePartnerOrg, savePartnerShare,
  setNotifyChoice, startInviteSetup,
} from '@/app/i/[slug]/(portal)/invite-setup-actions'
import { InviteSetup } from './InviteSetup'

/**
 * The invited person's short setup, at the top of their home screen: a staff seat on the Talent Hub's Home, a partner's people on
 * "Your partnership", a member employer on its Employer view. Renders nothing for an administrator (they get the program builder),
 * and nothing once the setup is through and no to-do is left. Fail-soft: a read error shows the page without it.
 */
export async function InviteSetupCard({ ctx, where, slots }: { ctx: WorkspaceContext; where: 'hub' | 'partnerview' | 'employer'; slots?: Partial<Record<InviteStepKey, ReactNode>> }) {
  const data = await inviteSetupFor(ctx, where).catch((e) => {
    console.error('invite setup load failed', e)
    return null
  })
  if (!data) return null
  if (data.finished && data.todos.length === 0) return null
  const slug = ctx.institution.slug
  const live = !data.demo && ctx.mode !== 'demo-guest'
  return (
    <InviteSetup
      data={data}
      slots={slots}
      actions={live ? {
        start: startInviteSetup.bind(null, slug),
        mark: markInviteStep.bind(null, slug),
        notify: setNotifyChoice.bind(null, slug),
        partnerOrg: savePartnerOrg.bind(null, slug),
        partnerArea: savePartnerArea.bind(null, slug),
        partnerColleague: invitePartnerColleague.bind(null, slug),
        partnerShare: savePartnerShare.bind(null, slug),
        companyColleague: inviteCompanyColleague.bind(null, slug),
        finish: finishInviteSetup.bind(null, slug),
      } : null}
    />
  )
}
