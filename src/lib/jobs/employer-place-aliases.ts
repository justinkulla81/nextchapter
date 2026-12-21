// Places some employers' own job systems give as a campus or office name rather than a town, which the crawler (ncrawl) cannot
// resolve, so the row was stored with no town or state and left out of the place pages and region boards (2026-12-21: 40 open
// University of Louisville jobs at "Belknap Campus" or "Health Sciences Center"; Papa John's "HQ_Louisville" and
// "Store 2_IN/Clarksville/Highway 131"). Each alias applies only to its employer's own job system (url prefix), so a generic
// name such as "Health Sciences Center" is never read as Louisville for anyone else. Pure: no database.

interface PlaceAlias {
  urlPrefix: string
  place: (location: string) => { city: string; state: string } | null
}

const LOUISVILLE = { city: 'Louisville', state: 'KY' }

const ALIASES: PlaceAlias[] = [
  // University of Louisville's campuses (all in Louisville). "Non-Campus Other" and "Remote" say nothing about the place.
  { urlPrefix: 'https://uofl.wd1.myworkdayjobs.com/', place: (l) => (/^(belknap campus|health sciences center|shelby campus|downtown campus)\b/i.test(l.trim()) ? LOUISVILLE : null) },
  // Papa John's: its Louisville headquarters, and stores written "Store <n>_<ST>/<Town>/<Street>".
  {
    urlPrefix: 'https://papajohns.wd1.myworkdayjobs.com/',
    place: (l) => {
      if (/^HQ_Louisville\b/i.test(l.trim())) return LOUISVILLE
      const m = /^Store \d+_([A-Z]{2})\/([^/;]+)\//.exec(l.trim())
      return m ? { city: m[2].trim(), state: m[1] } : null
    },
  },
]

/** The town and state an employer's own place name stands for, or null when the url or the name is not one we know. */
export function employerAliasPlace(url: string, location: string | null | undefined): { city: string; state: string } | null {
  if (!location) return null
  const alias = ALIASES.find((a) => url.startsWith(a.urlPrefix))
  return alias ? alias.place(location) : null
}
