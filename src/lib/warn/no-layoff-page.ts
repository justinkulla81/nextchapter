/**
 * Employers that get no layoff page at all, not even the "no layoff filing on record" page: their address goes to the homepage, not the layoff tracker.
 * For a company we listed by mistake and that asked us to take it down, so the page asking "Is <company> laying off employees?"
 * does not read as an accusation. Add one only on the owner's word, with the date and why.
 */
export const NO_LAYOFF_PAGE: ReadonlySet<string> = new Set([
  // EiDLexit: a Dec 8 2026 headquarters move (Dallas to Houston) was filed as a layoff; the company flagged it and the owner asked for
  // no page (2026-12-10).
  'eidlexit',
])
