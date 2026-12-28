'use server'

// Stand-ins for the industry tracker's server actions on the dev preview: nothing is saved.

const wait = () => new Promise((r) => setTimeout(r, 500))

export async function previewSave(codes: string[], min: number) {
  await wait()
  return { ok: true, message: `Tracking ${codes.length} industries. New layoffs of ${min} or more workers become to-dos.` }
}

export async function previewCreateLink(a: { sector: string; city: string; state: string }) {
  await wait()
  return { ok: true, url: `https://launchyournextchapter.com/i/demo-one-louisville-e8d04/c/${a.sector}-layoffs-${a.city.toLowerCase()}`, message: 'Link created. It is also in Reports › Campaign report, where its visits and sign-ups are counted.' }
}

export async function previewMarkDone(eventId: string) {
  await wait()
  return { ok: !!eventId }
}
