import { feedPlace } from '@/lib/jobs/feed-place'
import { metroPlace } from '@/lib/jobs/metro-region'

// The town, state and covered metro (CBSA) an internship's location text names ("Louisville, KY", "Austin, Texas, United
// States"). The same readers the job feeds use (feedPlace, metroPlace): only a town in the bundled place list counts, and a
// metro only when it is one the metro list covers. Null fields when the text names neither. No database access.

export function internshipPlace(location: string | null | undefined): { locationCity: string | null; locationState: string | null; cbsaCode: string | null } {
  const place = feedPlace(location)
  if (!place) return { locationCity: null, locationState: null, cbsaCode: null }
  return { locationCity: place.city, locationState: place.state, cbsaCode: metroPlace(location)?.cbsa ?? null }
}
