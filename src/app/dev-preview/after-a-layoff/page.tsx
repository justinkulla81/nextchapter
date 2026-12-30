import { LetGoStart } from '@/components/marketing/LetGoStart'
import type { LetGoState } from '@/lib/layoffs/let-go-types'

const EXAMPLE = { slug: 'example-software', name: 'Example Software' }
const STATES: LetGoState[] = [
  { status: 'ask', company: '', title: '' },
  { status: 'found', title: 'Program Manager', company: EXAMPLE, total: 230, totalCapped: false },
  { status: 'found', title: 'Program Manager', company: null, total: 1000, totalCapped: true },
  { status: 'found', title: 'Lamplighter', company: null, total: 0, totalCapped: false },
]

/** The questions and the email step of /after-a-layoff with sample data. */
export default function Page() {
  return (
    <div className="theme-redesign bg-white text-ink">
      {STATES.map((s, i) => (
        <section key={i} className="mb-10 bg-tint-sky px-6 py-16"><LetGoStart initial={s} utmSource={null} /></section>
      ))}
    </div>
  )
}
