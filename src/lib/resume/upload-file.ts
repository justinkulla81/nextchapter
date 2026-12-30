/** The host turns away a request body over 4.5 MB before our code sees it, so the browser checks first (measured 2026-12-30: 5 MB gets a 413). */
export const RESUME_BROWSER_MAX_BYTES = 4 * 1024 * 1024

/** Why a chosen résumé file cannot be uploaded, in words the person can act on; null when it can. */
export function resumeFileProblem(file: { name: string; size: number }): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (ext !== 'pdf' && ext !== 'docx') return 'That file type will not work here. Save your résumé as a PDF or Word (.docx) file and choose it again.'
  if (file.size === 0) return 'That file is empty. Choose another one.'
  if (file.size > RESUME_BROWSER_MAX_BYTES) return 'That file is over 4 MB, usually because of a photo or scan. Save it as a smaller PDF and choose it again.'
  return null
}
