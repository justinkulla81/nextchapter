import { LetGoStart } from '@/components/marketing/LetGoStart'
import { INDUSTRIES } from '@/lib/seo/topics'
import type { LetGoState } from '@/lib/layoffs/let-go-types'

const industries = INDUSTRIES.map((i) => i.name)
const STATES: LetGoState[] = [
  {
    status: 'found', company: { slug: 'example-software', name: 'Example Software' }, industry: 'Technology & Software', stateName: 'New York', total: 702,
    employers: [['Northwind', 1202], ['Contoso', 960], ['Fabrikam Networks', 811], ['Tailspin', 791], ['Litware', 781], ['Proseware Systems', 752], ['Adventure Works', 722], ['Wingtip', 604]].map(([name, openNow]) => ({ name: String(name), href: `/employers/${String(name).toLowerCase()}`, openNow: Number(openNow) })),
  },
  { status: 'unknown', typed: 'A small company' },
]

/** The answer and "not on file" screens of /after-a-layoff with sample data. */
export default function Page() {
  return (
    <div className="theme-redesign bg-white text-ink">
      {STATES.map((s) => (
        <section key={s.status} className="mb-10 bg-tint-sky px-6 py-16"><LetGoStart initial={s} industries={industries} utmSource={null} /></section>
      ))}
    </div>
  )
}
