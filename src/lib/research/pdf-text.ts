import 'server-only'
import { extractText, getDocumentProxy } from 'unpdf'

/** The text of a PDF, or null when it has none worth reading (a scan). Throws on a broken file. */
export async function pdfText(bytes: Uint8Array, maxChars: number): Promise<string | null> {
  // A copy: pdf.js takes over the buffer it is given.
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length >= 200 ? clean.slice(0, maxChars) : null
}
