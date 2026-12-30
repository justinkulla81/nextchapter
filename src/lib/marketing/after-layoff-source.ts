// Where a lead from /after-a-layoff came from: "after-a-layoff:<utm_source>". The owner shares the page on LinkedIn, so no tag means
// "after-a-layoff:li" (owner decision, 2026-11-09). Pure: the form uses it in the browser, the lead action on the server.

/** What the form sends when it is submitted before its scripts load and cannot read the address: the server reads the tag instead. */
export const AFTER_LAYOFF_UNTAGGED = 'after-a-layoff'

export function afterLayoffSource(utm: string | null | undefined): string {
  const tag = (utm ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60)
  return `after-a-layoff:${tag || 'li'}`
}

export function afterLayoffSourceFromUrl(url: string | null | undefined): string {
  try {
    return afterLayoffSource(new URL(url ?? '').searchParams.get('utm_source'))
  } catch {
    return afterLayoffSource(null)
  }
}
