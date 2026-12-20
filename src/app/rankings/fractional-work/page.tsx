import type { Metadata } from 'next'
import Link from 'next/link'
import { SeoPage, H2, LINK } from '@/components/seo/SeoPage'
import { Chips } from '@/components/topics/blocks'
import { FractionalList } from '@/components/fractional/FractionalList'
import { CHECKED_ON, FRACTIONAL_PLATFORMS } from '@/lib/fractional/platforms'
import { PROFESSIONS, PROFESSION_KEYS } from '@/lib/fractional/professions'
import { LIST_PATH, byPay, forProfession, ordered, payLabel, platformPath, professionPath, toRow } from '@/lib/fractional/rank'
import { KIND_LABEL, type PlatformKind } from '@/lib/fractional/types'
import { RANKINGS_HERO } from '@/lib/rankings/art'
import { SITE_URL } from '@/lib/seo/facts'
import { titleMeta } from '@/lib/seo/title'

// The fractional, freelance, expert-network and AI-training platforms professionals sign up with, ranked by Trustpilot rating
// and by published pay. Curated data (src/lib/fractional/platforms.ts): no database read, built once at deploy.

export const dynamic = 'force-static'

const N = FRACTIONAL_PLATFORMS.length
const TITLE = 'Best fractional work platforms, ranked by rating and pay'
const DESC = `${N} fractional, freelance, expert-network and AI-training platforms for professionals like Mercor, Outlier, Toptal and GLG, ranked by Trustpilot rating and published hourly pay, with who each takes and how to get in.`

export const metadata: Metadata = {
  title: titleMeta(TITLE),
  description: DESC,
  alternates: { canonical: LIST_PATH },
  openGraph: { title: TITLE, description: DESC, url: `${SITE_URL}${LIST_PATH}`, type: 'website' },
}

const checked = new Date(CHECKED_ON).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const KINDS: PlatformKind[] = ['AI_TRAINING', 'FRACTIONAL_EXEC', 'EXPERT_NETWORK', 'FREELANCE', 'ACCOUNTING_FINANCE', 'LEGAL', 'HEALTHCARE', 'MARKETING', 'HR_SALES', 'EDUCATION', 'SCIENCE', 'LANGUAGES', 'REAL_ESTATE']
const KIND_WHAT: Record<PlatformKind, string> = {
  AI_TRAINING: 'You write, check and grade answers so AI models get better at your field. Paid by the hour or task, from home, on your own hours; most take an unpaid test instead of an interview.',
  FRACTIONAL_EXEC: 'Part-time or interim leadership and project work (a fractional CFO, CMO or COO, a six-month strategy project) matched to you by the platform.',
  EXPERT_NETWORK: 'Paid one-hour calls where investors and consultants ask about the industry you know. You set your rate; there is no set number of hours.',
  FREELANCE: 'Open marketplaces and vetted networks where you bid for or are matched to projects and set your own rate.',
  ACCOUNTING_FINANCE: 'Networks that place accountants and finance professionals on part-time, project and interim work.',
  LEGAL: 'Networks that place lawyers and legal professionals on contract, part-time and project work.',
  MARKETING: 'Networks and marketplaces that place freelance and fractional marketers, writers and designers on retainers and projects.',
  HR_SALES: 'Networks that place fractional HR leaders, contract recruiters and sales reps, paid hourly, by placement or on commission.',
  EDUCATION: 'Online tutoring, teaching, course-building and test-scoring work for teachers, professors and subject experts, paid by the lesson, hour or item.',
  SCIENCE: 'Contract, consulting, prize-challenge and expert-witness work for scientists, engineers and researchers.',
  LANGUAGES: 'Remote interpreting, translation, localization and language AI-data work for bilingual professionals, paid by the minute, word or hour.',
  REAL_ESTATE: 'Per-assignment and contract work for appraisers, inspectors, analysts, leasing agents and transaction coordinators, paid per report, per showing or by the hour.',
  HEALTHCARE: 'Telehealth, per-diem, locum and paid-survey work for doctors, nurses, pharmacists and other clinicians, booked shift by shift or case by case.',
}

export default function FractionalWorkList() {
  const rated = ordered(FRACTIONAL_PLATFORMS, 'rated')
  const paid = [...FRACTIONAL_PLATFORMS].sort(byPay)
  const publishing = FRACTIONAL_PLATFORMS.filter((p) => p.pay).length
  const ai = FRACTIONAL_PLATFORMS.filter((p) => p.kind === 'AI_TRAINING')
  const aiTop = [...ai].sort(byPay)[0]
  const professions = PROFESSION_KEYS.map((k) => ({ key: k, label: PROFESSIONS[k].label })).filter((p) => forProfession(p.key as keyof typeof PROFESSIONS).length > 0)
  const faq = [
    { q: 'What is fractional work?', a: 'Part-time, interim or project work for an experienced professional, usually alongside other clients or a job: a fractional CFO two days a week, a three-month project, paid expert calls, or AI-training tasks done from home on your own hours.' },
    { q: 'How much does AI training work pay?', a: `The ${ai.length} AI-training platforms on this list publish rates up to $${aiTop?.pay?.high ?? aiTop?.pay?.low} an hour (${aiTop?.name}). Expert work in finance, law, medicine or software pays the most; general writing and rating tasks pay less. Most pay by the hour or the task, and none guarantees hours.` },
    { q: 'Which fractional work platform pays the most?', a: `${paid[0].name} publishes the highest rate on this list (${payLabel(paid[0])}), then ${paid[1].name} (${payLabel(paid[1])}) and ${paid[2].name} (${payLabel(paid[2])}). Rates are what each platform states; what you earn depends on your field and the work offered.` },
    { q: 'Which is the best rated?', a: `On Trustpilot, ${rated[0].name} rates highest (${rated[0].rating?.stars.toFixed(1)} of 5 from ${rated[0].rating?.reviews.toLocaleString('en-US')} reviews), then ${rated[1].name} and ${rated[2].name}. Ratings mix reviews from workers and from the companies that hire through the platform.` },
  ]
  return (
    <SeoPage
      look="scene"
      calm
      hero={RANKINGS_HERO}
      trail={[{ name: 'Rankings', path: '/rankings' }, { name: 'Fractional work platforms', path: LIST_PATH }]}
      h1="Fractional work and AI-training platforms, ranked"
      lede={<>{N} platforms where experienced professionals find fractional, interim, freelance, expert-call and AI-training work, ranked by Trustpilot rating and by the hourly pay each publishes. {publishing} of them publish a rate. Pick your profession to see the ones that take people like you, and open a platform to see how to get in. Checked {checked}.</>}
      jsonLd={[
        { '@context': 'https://schema.org', '@type': 'ItemList', name: TITLE, url: `${SITE_URL}${LIST_PATH}`, numberOfItems: N, itemListElement: rated.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: `${SITE_URL}${platformPath(p.slug)}` })) },
        { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
      ]}
    >
      <section aria-labelledby="list" className="mt-8">
        <h2 id="list" className={H2}>The ranking</h2>
        <div className="mt-4"><FractionalList rows={rated.map(toRow)} professions={professions} placement="fractional_hub" /></div>
      </section>

      <section aria-labelledby="professions" className="mt-10">
        <h2 id="professions" className={H2}>By profession</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Each profession&rsquo;s own ranking of the platforms that take it.</p>
        <div className="mt-4">
          <Chips kind="fractional_to_profession" event="fractional_link_clicked" items={professions.map((p) => ({ href: professionPath(p.key as keyof typeof PROFESSIONS), label: `For ${PROFESSIONS[p.key as keyof typeof PROFESSIONS].people}`, detail: String(forProfession(p.key as keyof typeof PROFESSIONS).length) }))} />
        </div>
      </section>

      <section aria-labelledby="kinds" className="mt-10">
        <h2 id="kinds" className={H2}>The kinds of work</h2>
        <ul className="mt-4 grid max-w-4xl gap-4 sm:grid-cols-2">
          {KINDS.map((k) => {
            const list = FRACTIONAL_PLATFORMS.filter((p) => p.kind === k)
            if (!list.length) return null
            return (
              <li key={k} className="rounded-xl border border-border bg-white p-5">
                <h3 className="text-base font-semibold text-navy">{KIND_LABEL[k]} ({list.length})</h3>
                <p className="mt-1 text-sm">{KIND_WHAT[k]}</p>
                <p className="mt-2 text-sm">{list.map((p, i) => <span key={p.slug}>{i > 0 && ', '}<Link prefetch={false} href={platformPath(p.slug)} className={LINK}>{p.name}</Link></span>)}</p>
              </li>
            )
          })}
        </ul>
        <p className="mt-4 max-w-3xl text-sm">Looking for a fractional or interim job with one employer instead? <Link prefetch={false} href="/jobs/type/fractional" className={LINK}>See open fractional jobs</Link>, <Link prefetch={false} href="/jobs/type/interim" className={LINK}>interim jobs</Link> and <Link prefetch={false} href="/jobs/type/contract" className={LINK}>contract jobs</Link> on employers&rsquo; own career sites.</p>
      </section>

      <section aria-labelledby="faq" className="mt-10">
        <h2 id="faq" className={H2}>Questions people ask</h2>
        <dl className="mt-4 max-w-3xl space-y-4 text-sm">
          {faq.map((f) => <div key={f.q}><dt className="font-semibold text-navy">{f.q}</dt><dd className="mt-1">{f.a}</dd></div>)}
        </dl>
      </section>

      <section aria-labelledby="method" className="mt-10">
        <h2 id="method" className={H2}>How we rank them</h2>
        <div className="mt-3 max-w-3xl space-y-3 text-sm">
          <p><span className="font-medium text-navy">Highest rated</span> orders platforms by their Trustpilot score, then by the number of reviews. A platform with fewer than 25 reviews shows its score but is not ranked on it, and comes after the rated ones.</p>
          <p><span className="font-medium text-navy">Most pay</span> orders them by the highest hourly rate the platform itself publishes (on its site or its own job posts), then by the bottom of its range. Expert networks pay per call; their range is the hourly rate experts typically set. A platform that publishes no rate comes last.</p>
          <p>We read each platform&rsquo;s own sign-up and pay pages and its Trustpilot page in {checked}. Rates and rules change; check the platform&rsquo;s page before you apply.</p>
        </div>
      </section>
    </SeoPage>
  )
}
