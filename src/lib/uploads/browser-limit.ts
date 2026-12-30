// What a browser can send us in one form. Vercel turns away a request body over 4.5 MB before our code runs (measured 2026-12-30: a 5 MB
// POST gets a 413, 4 MB passes), so a form checks the file when it is chosen and never promises more than this. The rest of the 4.5 MB is
// room for the form's other fields. Files that go straight to storage (the mailing composer's attachment) are not bound by it.
// Safe to import on both sides: the server's own size checks use the same number.

export const BROWSER_MAX_UPLOAD_BYTES = 4 * 1024 * 1024

/** The picture types validateUpload accepts (SVG and HEIC are not among them). */
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp']
export const RESUME_EXTS = ['pdf', 'docx']

export type UploadFileKind = 'resume' | 'image' | 'csv' | 'file'
export type FileProblem = { reason: 'type' | 'empty' | 'size' | 'total'; message: string }

const HOW_TO_SHRINK: Record<UploadFileKind, string> = {
  resume: 'usually because of a photo or scan. Save it as a smaller PDF and choose it again.',
  image: 'so it was not added. Choose a smaller copy, or a screenshot of it.',
  csv: 'so it was not added. Split it into smaller files and upload them one at a time.',
  file: 'so it was not added. Save a smaller copy and choose it again.',
}

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`

/** "PNG, JPG or WEBP" from a list of extensions (jpeg is the same thing as jpg to a person). */
const typeNames = (exts: string[]) => {
  const names = exts.filter((e) => e !== 'jpeg').map((e) => e.toUpperCase())
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names[0]
}

/**
 * Why a chosen file cannot be sent, in words the person can act on; null when it can. `exts` is the list the server accepts (leave it out
 * to let the server judge the type), `maxBytes` a limit below the shared one, `otherBytes` the other files already chosen in the same form.
 */
export function fileProblem(
  file: { name: string; size: number },
  { kind = 'file', exts, maxBytes = BROWSER_MAX_UPLOAD_BYTES, otherBytes = 0 }: { kind?: UploadFileKind; exts?: readonly string[]; maxBytes?: number; otherBytes?: number } = {},
): FileProblem | null {
  const allowed = exts ?? (kind === 'resume' ? RESUME_EXTS : undefined)
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : ''
  if (allowed && !allowed.includes(ext)) {
    const message =
      kind === 'resume'
        ? 'That file type will not work here. Save your résumé as a PDF or Word (.docx) file and choose it again.'
        : `That file type will not work here. Choose a ${typeNames([...allowed])} file.`
    return { reason: 'type', message }
  }
  if (file.size === 0) return { reason: 'empty', message: 'That file is empty. Choose another one.' }
  const limit = Math.min(maxBytes, BROWSER_MAX_UPLOAD_BYTES)
  if (file.size > limit) return { reason: 'size', message: `That file is over ${mb(limit)}, ${HOW_TO_SHRINK[kind]}` }
  if (file.size + otherBytes > BROWSER_MAX_UPLOAD_BYTES) {
    return { reason: 'total', message: `Your files are over ${mb(BROWSER_MAX_UPLOAD_BYTES)} together, so this one was not added. Save the others first, then add it, or choose a smaller copy.` }
  }
  return null
}
