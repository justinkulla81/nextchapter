// Proof page and badge links, shared by the results screen, the proof page
// and the Open Badges endpoints. Pure.
import type { CrucibleVariantKey } from './variants'

export const NEN_BASE_URL = 'https://launchyournextchapter.com/noexperience'
export const NEN_ISSUER_NAME = 'noexperienceneeded.ai'

export const proofUrl = (slug: string) => `${NEN_BASE_URL}/p/${slug}`

// The badge is given for a passing score (75+) only, so it means something.
export const BADGE_MIN_SCORE = 75

export const BADGE_TRACK_LABEL: Record<CrucibleVariantKey, string> = {
  CODE: 'Engineering',
  MARKETING: 'Marketing',
  DATA: 'Data',
  DESIGN: 'Design',
  BUSINESS: 'Business and operations',
}

export const badgeName = (variant: CrucibleVariantKey) => `AI Judgment: ${BADGE_TRACK_LABEL[variant]}`

// LinkedIn's "Add to profile" link for a certification. The candidate
// clicks it and adds the entry themselves; nothing is posted for them.
export function linkedInAddUrl(input: { variant: CrucibleVariantKey; slug: string; issuedAt: Date }): string {
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: badgeName(input.variant),
    organizationName: NEN_ISSUER_NAME,
    issueYear: String(input.issuedAt.getUTCFullYear()),
    issueMonth: String(input.issuedAt.getUTCMonth() + 1),
    certUrl: proofUrl(input.slug),
    certId: input.slug,
  })
  return `https://www.linkedin.com/profile/add?${params.toString()}`
}
