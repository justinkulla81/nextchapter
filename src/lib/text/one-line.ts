/** Text on one line: every run of whitespace, line breaks included, becomes one space. An email subject with a line break is refused. */
export const oneLine = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim()
