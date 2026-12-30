import { BROWSER_MAX_UPLOAD_BYTES, fileProblem } from '@/lib/uploads/browser-limit'

/** The most a résumé form can take: the shared limit on what a browser can send us (lib/uploads/browser-limit). */
export const RESUME_BROWSER_MAX_BYTES = BROWSER_MAX_UPLOAD_BYTES

/** Why a chosen résumé file cannot be uploaded, in words the person can act on; null when it can. */
export function resumeFileProblem(file: { name: string; size: number }): string | null {
  return fileProblem(file, { kind: 'resume' })?.message ?? null
}
