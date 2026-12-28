// Anonymous by default (owner, 2026-12-23: "default has to be anonymous"). A person who joins a chamber or economic development
// organization on their own, through one of its links (a campaign link, a layoff sign-up page, Suggested on NextChapter, a Come home
// page, a household link), is in its counts but not on its lists by name until they tick "Let <org> see my name and follow up with me"
// (consent SHARE_NAME, at the welcome step or later on Privacy & sharing). People the organization added by name itself (a roster
// upload, a staff add, an employer's layoff list, a college list it invited) keep their names, as before.
//
// Stored on the member row (InstitutionMember.joinedVia, .anonymous) so every staff list filters with one indexed column, never a
// consent join: src/lib/plans/visible-members.ts leaves anonymous members out of every staff-facing named read. Pure and client-safe.

import { isRegionalProgramOrg } from '@/lib/regions/program-org-types'

export const JOINED_VIA = ['campaign', 'seat', 'suggested', 'come_home', 'household'] as const
export type JoinedVia = (typeof JOINED_VIA)[number]

/** The fields a self-join writes on a new member row: anonymous for a chamber or EDO, nothing for any other organization. */
export function selfJoinFields(orgType: string | null | undefined, via: JoinedVia): { joinedVia?: JoinedVia; anonymous?: boolean } {
  return isRegionalProgramOrg(orgType) ? { joinedVia: via, anonymous: true } : {}
}

/** Whether the welcome step and Privacy & sharing offer the "see my name and follow up with me" choice: only to people who joined through a link. */
export const offersNameChoice = (m: { joinedVia: string | null | undefined } | null | undefined, orgType: string | null | undefined): boolean => !!m?.joinedVia && isRegionalProgramOrg(orgType)

/** The member row's fields after the person's choice. Ticking it names them; unticking makes them anonymous again. */
export const nameChoiceFields = (share: boolean) => ({ anonymous: !share })

/** How a member is named to staff: their name, or nobody when they are anonymous (a feed item reads "Someone joined"). */
export function staffName(m: { anonymous?: boolean | null; firstName?: string | null }): string | null {
  return m.anonymous ? null : m.firstName?.trim() || null
}

/** The note under a staff list that leaves anonymous people out. Null when there are none. */
export function anonymousNote(n: number): string | null {
  if (n <= 0) return null
  return `${n.toLocaleString('en-US')} more ${n === 1 ? 'person' : 'people'} joined through your links and ${n === 1 ? 'has' : 'have'} not asked you to see ${n === 1 ? 'their name' : 'their names'}. They are in your counts; each one can choose to share their name and ask for help.`
}

export const NAME_CHOICE_LABEL = (org: string) => `Let ${org} see my name and follow up with me`
export const NAME_CHOICE_HELP = (org: string) =>
  `Off: ${org} counts you without your name. On: ${org} sees your name and email and can follow up with you, like introductions to local employers that are hiring. You can change this any time.`
