import type { Metadata } from 'next'
import Link from 'next/link'
import { CrucibleWordmark } from '@/components/crucible/CrucibleWordmark'
import { DOL_AREAS, DOL_FRAMEWORK_SOURCE, DOL_PRINCIPLES } from '@/lib/crucible/partners/dol-framework'
import { NEN_BASE_URL } from '@/lib/crucible/proof'

export const metadata: Metadata = {
  title: { absolute: 'noexperienceneeded.ai and the DOL AI Literacy Framework' },
  description: "How the noexperienceneeded.ai challenge lines up with the five content areas and seven delivery principles of the U.S. Department of Labor's AI Literacy Framework.",
  alternates: { canonical: `${NEN_BASE_URL}/ai-literacy` },
}

// Static: no database. For workforce boards and colleges weighing the challenge for a group.
export default function NenAiLiteracyPage() {
  return (
    <div className="flex flex-1 flex-col bg-off-white">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex max-w-3xl items-center px-6 py-4">
          <Link href="/noexperience">
            <CrucibleWordmark className="text-xl" />
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl space-y-10 px-6 py-12">
        <div className="space-y-3">
          <h1 className="text-3xl font-bold">How the challenge maps to the DOL AI Literacy Framework</h1>
          <p className="text-muted-foreground">
            In {DOL_FRAMEWORK_SOURCE.notice} ({DOL_FRAMEWORK_SOURCE.issued}), the U.S. Department of Labor set out five content areas and seven
            delivery principles for AI literacy. Below is how the noexperienceneeded.ai challenge covers each one, and how a partner organization&apos;s
            dashboard measures it. This is our own mapping of voluntary guidance, not a DOL review or endorsement.
          </p>
          <p className="text-sm">
            <a href={DOL_FRAMEWORK_SOURCE.url} className="text-primary underline underline-offset-4" target="_blank" rel="noopener noreferrer">
              Read the framework ({DOL_FRAMEWORK_SOURCE.notice}, PDF)
            </a>
          </p>
        </div>

        <section className="space-y-6">
          <h2 className="text-xl font-semibold">The five content areas</h2>
          {DOL_AREAS.map((a) => (
            <div key={a.key} className="space-y-2">
              <h3 className="font-semibold">
                {a.number}. {a.name}
              </h3>
              <p className="text-sm text-muted-foreground">DOL: {a.dolSummary}.</p>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {a.inNen.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <p className="text-sm">
                <span className="font-medium">Measured as:</span> {a.measure.charAt(0).toLowerCase() + a.measure.slice(1)}.
              </p>
            </div>
          ))}
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">The seven delivery principles</h2>
          <ul className="space-y-2 text-sm">
            {DOL_PRINCIPLES.map((p) => (
              <li key={p.number}>
                <span className="font-medium">
                  {p.number}. {p.name}:
                </span>{' '}
                {p.inNen}
              </li>
            ))}
          </ul>
        </section>

        <div>
          <Link href="/noexperience/test" className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Take the challenge
          </Link>
        </div>
      </main>
    </div>
  )
}
