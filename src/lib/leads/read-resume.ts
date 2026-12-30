import 'server-only'
import { validateUpload } from '@/lib/uploads/validate-upload'
import { extractResumeText } from '@/lib/resume/extract-text'
import { RESUME_MIN_CHARS, TEXT_MAX_CHARS } from '@/lib/tools/resume-job-match'
import { BROWSER_MAX_UPLOAD_BYTES } from '@/lib/uploads/browser-limit'

// Reads an uploaded résumé's text for the public résumé boxes (job pages, layoff pages, the relocation pages). Nothing is stored.
export const RESUME_MAX_FILE_SIZE = BROWSER_MAX_UPLOAD_BYTES
const UNREADABLE = 'We could not read the text in that file. Try the Word version, or a PDF saved from Word or Google Docs (a scanned page has no text to read).'

export async function readResume(file: File | null): Promise<{ text: string; ext: string; contentType: string } | { error: string }> {
  if (!file || file.size === 0) return { error: 'Choose your résumé: a PDF or Word (.docx) file.' }
  const check = await validateUpload(file, 'resume', RESUME_MAX_FILE_SIZE)
  if (!check.ok) return { error: check.error }
  const read = await extractResumeText(file, check.ext === 'pdf' ? 'pdf' : 'docx')
  const body = (read.text ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX_CHARS)
  if (body.length < RESUME_MIN_CHARS) return { error: UNREADABLE }
  return { text: body, ext: check.ext, contentType: check.contentType }
}
