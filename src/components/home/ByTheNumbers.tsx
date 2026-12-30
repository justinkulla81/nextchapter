import { AVERAGE_WEEKS_UNEMPLOYED as WEEKS, LTU_JAN_SEP as LTU } from '@/lib/facts/current-figures'

const REPORT = `NextChapter White Collar Employment Report, ${LTU.edition} (Census CPS microdata)`
const STATS = [
  {
    value: `${LTU.whiteCollarShare.y2026}%`,
    label: `Of unemployed white-collar workers had been out of work 27 weeks (about six months) or more, ${LTU.months}, up from ${LTU.whiteCollarShare.y2025}% a year earlier. The rise is larger than its margin of error (+${LTU.whiteCollarShare.change} points, ±${LTU.whiteCollarShare.margin90}).`,
    href: LTU.reportPath,
    source: REPORT,
  },
  {
    value: `${LTU.whiteCollar55to64.y2026}%`,
    label: `Of unemployed white-collar workers aged 55 to 64 had been out of work 27 weeks or more, ${LTU.months}, up from ${LTU.whiteCollar55to64.y2025.toFixed(1)}% a year earlier.`,
    href: LTU.reportPath,
    source: REPORT,
  },
  {
    value: `${WEEKS.weeks} weeks`,
    label: `The average time unemployed people had been looking so far in ${WEEKS.month}, up from ${WEEKS.yearEarlier} weeks a year earlier.`,
    href: WEEKS.url,
    source: `Bureau of Labor Statistics, ${WEEKS.month}, seasonally adjusted`,
  },
]

export function ByTheNumbers() {
  return (
    <div>
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <h3 className="text-xl font-semibold text-navy">You&apos;re not imagining it</h3>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">
            Whatever your situation, it&apos;s real and well-documented in the labor market — not a
            personal failing.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STATS.map((stat) => (
            <div key={stat.label} className="rounded-xl border border-light-gray bg-white px-5 py-6">
              <p className="text-2xl font-bold text-brand">{stat.value}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{stat.label}</p>
              <a
                href={stat.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Source: {stat.source}
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
