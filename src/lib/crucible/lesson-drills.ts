import { CRUCIBLE_QA_POOL, type CrucibleQaScenario, type CrucibleVariantKey } from './variants'

// Two practice scenarios from other tracks (standard level), chosen by the
// session id. Other tracks on purpose: the same mistakes show up in every
// field, and a retry stays on the candidate's own track, so practising here
// never shows them their retry's answers.
export function lessonDrills(variant: CrucibleVariantKey, sessionId: string): { variant: CrucibleVariantKey; scenario: CrucibleQaScenario }[] {
  const tracks = (['BUSINESS', 'MARKETING', 'DATA', 'DESIGN', 'CODE'] as CrucibleVariantKey[]).filter((t) => t !== variant && t !== 'CODE')
  let h = 0
  for (let i = 0; i < sessionId.length; i++) h = (h * 31 + sessionId.charCodeAt(i)) >>> 0
  const picks: { variant: CrucibleVariantKey; scenario: CrucibleQaScenario }[] = []
  for (let k = 0; k < 2; k++) {
    const t = tracks[(h + k) % tracks.length]
    const list = CRUCIBLE_QA_POOL[t].MEDIUM
    picks.push({ variant: t, scenario: list[(h >>> 3) % list.length] })
  }
  return picks
}
