// The organization's job approval settings (Talent Hub › Jobs › Employer jobs; owner, 2026-12-21). One setting so far: jobs posted
// by a member company that is a current member skip the organization's review. Off by default, so every organization reviews each
// job until it chooses otherwise; everyone else's jobs still wait for it. NextChapter's own check still runs on every job. Stored in
// Institution.enabledFeatures.jobApproval. Pure: no database.

export interface JobApprovalSettings {
  /** Jobs from a current member company skip the organization's review queue. */
  autoApproveMembers: boolean
}

export function jobApprovalFrom(enabledFeatures: unknown): JobApprovalSettings {
  const raw = (enabledFeatures as { jobApproval?: { autoApproveMembers?: unknown } } | null | undefined)?.jobApproval
  return { autoApproveMembers: raw?.autoApproveMembers === true }
}

/**
 * Whether a job skips the organization's review: the setting is on and the poster is a member company of this organization whose
 * membership is current (not marked as no longer a member in Employer plans).
 */
export function skipsOrgReview(settings: JobApprovalSettings, poster: { memberCompanyId: string | null; currentMember: boolean }): boolean {
  return settings.autoApproveMembers && !!poster.memberCompanyId && poster.currentMember
}
