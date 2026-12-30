import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BROWSER_MAX_UPLOAD_BYTES, IMAGE_EXTS, fileProblem } from '@/lib/uploads/browser-limit'

const MB = 1024 * 1024
const tsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsx(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []))

describe('fileProblem', () => {
  it('stays under the 4.5 MB the host takes, with room for the other fields', () => {
    expect(BROWSER_MAX_UPLOAD_BYTES).toBeLessThan(4_300_000)
    expect(fileProblem({ name: 'a.pdf', size: 4 * MB })).toBeNull()
    expect(fileProblem({ name: 'a.pdf', size: 4 * MB + 1 })).toMatchObject({ reason: 'size', message: expect.stringContaining('over 4 MB') })
  })
  it('uses a lower server limit, and never a higher one', () => {
    expect(fileProblem({ name: 'logo.png', size: 3 * MB + 1 }, { kind: 'image', maxBytes: 3 * MB })?.message).toContain('over 3 MB')
    expect(fileProblem({ name: 'a.csv', size: 6 * MB }, { kind: 'csv', maxBytes: 10 * MB })?.message).toContain('over 4 MB')
  })
  it('names the types that work', () => {
    expect(fileProblem({ name: 'IMG_1.HEIC', size: 10 }, { kind: 'image', exts: IMAGE_EXTS })).toMatchObject({ reason: 'type', message: expect.stringContaining('PNG, JPG, GIF or WEBP') })
    expect(fileProblem({ name: 'IMG_1.JPEG', size: 10 }, { kind: 'image', exts: IMAGE_EXTS })).toBeNull()
    expect(fileProblem({ name: 'cv', size: 10 }, { kind: 'resume' })?.reason).toBe('type')
    expect(fileProblem({ name: 'a.pdf', size: 0 })?.reason).toBe('empty')
  })
  it('counts the other files in the same form', () => {
    expect(fileProblem({ name: 'b.png', size: 2 * MB }, { kind: 'image', otherBytes: 2.5 * MB })?.reason).toBe('total')
    expect(fileProblem({ name: 'b.png', size: 2 * MB }, { kind: 'image', otherBytes: 2 * MB })).toBeNull()
  })
})

describe('every upload form', () => {
  const files = [...tsx('src/components'), ...tsx('src/app')].map((path) => ({ path, text: readFileSync(path, 'utf8') }))
  // These check the file themselves (a drop zone), or send it straight to storage.
  const OWN_CHECK = ['HireabilityUpload', 'ResumeMatchBox', 'RelocateOpenBox', 'RelocateResumeBox', 'InboundForm']
  it('uses FileInput, or checks the file itself', () => {
    const raw = files.filter((f) => /type="file"/.test(f.text))
    for (const f of raw) {
      const name = f.path.split('/').pop()!.replace('.tsx', '')
      if (name === 'MailingComposer') continue // signed upload to storage, up to 25 MB
      expect(OWN_CHECK, `${f.path}: use FileInput (components/ui/file-input)`).toContain(name)
      expect(f.text).toContain('resumeFileProblem(')
    }
  })
  it('promises no more than 4 MB', () => {
    const over = files.flatMap((f) => [...f.text.matchAll(/(?:up to|under) (\d+) ?MB/gi)].filter((m) => Number(m[1]) > 4).map((m) => `${f.path}: ${m[0]}`))
    expect(over).toEqual([])
  })
})
