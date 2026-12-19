// Pure checks for the Ellucian CRM Recruit connector. Unit-tested in src/test/recruit-map.test.ts.
//
// Recruit runs on Microsoft Dynamics. Ellucian hosts most colleges' Recruit (the college's own CRM root URL, signed in
// through Ellucian's ADFS with an ADADMIN service or API account that Ellucian issues); newer environments are
// Dynamics 365 online (*.crm.dynamics.com, an Entra app), which the Reach / Raise checks already cover.

export { checkEnvUrl as checkOnlineUrl, isGuid, isTenant } from '../dataverse/map'

/** The college's Recruit root address, as Recruit shows it (Settings > Customizations > Developer Resources). */
export function checkCrmRootUrl(raw: string): { url: string; host: string } | { error: string } {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return { error: 'That isn’t a web address. Copy the CRM root address from Recruit: Settings > Customizations > Developer Resources.' }
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return { error: 'The CRM address must start with https:// and have no port or login in it.' }
  const host = u.hostname.toLowerCase()
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return { error: 'The CRM address needs a full host name. Copy it from Recruit: Settings > Customizations > Developer Resources.' }
  // Anything after the host breaks the sign-in: keep the root.
  return { url: `https://${host}`, host }
}

/** Ellucian's ADFS host: adfs4produs01.elluciancloud.com for production, adfs4testus01 for test. */
export function checkAdfsHost(raw: string): { host: string } | { error: string } {
  const host = raw.trim().replace(/^https:\/\//i, '').replace(/\/.*$/, '').toLowerCase()
  if (!/^adfs[a-z0-9-]*\.elluciancloud\.com$/.test(host)) return { error: 'The sign-in host is Ellucian’s ADFS, like adfs4produs01.elluciancloud.com.' }
  return { host }
}

/** ADADMIN\svc_… or ADADMIN\api_…; also accepted as svc_…@adadmin… (user principal name). */
export function checkServiceAccount(raw: string): { username: string } | { error: string } {
  const u = raw.trim()
  if (/^adadmin\\(svc|api)_[\w.-]+$/i.test(u) || /^(svc|api)_[\w.-]+@[\w.-]+$/i.test(u)) return { username: u }
  return { error: 'Use the ADADMIN service or API account Ellucian gave you, like ADADMIN\\svc_yourcollege. Ellucian issues these on request.' }
}

export const RECRUIT_AFFILIATIONS = ['STUDENT', 'ALUM'] as const
export type RecruitAffiliation = (typeof RECRUIT_AFFILIATIONS)[number]
