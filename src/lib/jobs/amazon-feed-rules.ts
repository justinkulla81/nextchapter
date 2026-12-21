// The national Amazon feed's pure rules (no database, no network). The job is src/lib/jobs/amazon-feed.ts.

/** Amazon's search answers at most 10,000 results for a query; the US (well over that) is read state by state. */
export const AMAZON_RESULT_CAP = 10_000
export const AMAZON_PAGE = 100
export const AMAZON_LIST_BUDGET_MS = 200_000
export const AMAZON_MAX_NEW_PER_RUN = 1_500

/** The job id in a stored Amazon link (https://www.amazon.jobs/en/jobs/<id>/<title>, or a bare id). */
export function amazonIdOf(url: string): string | null {
  const m = url.match(/amazon\.jobs\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?jobs\/(\d+)/i)
  return m ? m[1] : null
}

/** "Austin, Texas, USA" is a US job; a job listed only at a non-US place is not. */
export function isUsAmazonLocation(normalized: string | undefined): boolean {
  return !!normalized && /,\s*USA$/.test(normalized.trim())
}
