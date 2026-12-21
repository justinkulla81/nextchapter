'use server'

// Stand-ins for the Admin › Branding actions in the dev preview: they change nothing.
export async function previewNoop(): Promise<{ ok?: boolean; message?: string; error?: string } | undefined> {
  return { ok: true, message: 'Preview: nothing was saved.' }
}
