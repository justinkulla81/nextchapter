// Lists the articles the owner sent to news@ (and the academic papers sent to research@) that were judged useful for the
// monthly White Collar Employment Report, so the person drafting the edition
// reads and cites them. Also lists news@ articles nobody could route (page
// unreadable, routing failed): those need a human read before the edition ships.
//
// Writes data/employment-report/<YYYY-MM>/owner-articles.md and prints it.
// --mark-used stamps reportUsedAt on the listed rows once the edition is drafted,
// so the next edition does not list them again.
//
// Run: npm run report:articles -- --month 2026-12 [--mark-used]
//
// Reads: news@ rows only (tens a month), narrow columns plus a 600-character
// excerpt. Well under 1 MB a run.
import { mkdirSync, writeFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function main() {
  const month = arg('--month')
  if (!month || !/^\d{4}-\d{2}$/.test(month)) throw new Error('Pass --month YYYY-MM (the edition being drafted)')
  const markUsed = process.argv.includes('--mark-used')

  // Everything sent to news@ up to the end of the edition month that no edition has taken in yet:
  // an article sent late in the previous month is not lost.
  const [y, m] = month.split('-').map(Number)
  const end = new Date(Date.UTC(y, m, 1))
  const since = new Date(Date.UTC(y, m - 4, 1))
  const select = { id: true, url: true, title: true, newsTitle: true, summary: true, suggestedAction: true, createdAt: true } as const

  const forReport = await prisma.researchLibraryItem.findMany({
    where: { forReport: true, reportUsedAt: null, createdAt: { gte: since, lt: end } },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select,
  })
  // The same story sent to both news@ and research@ is listed once (the news@ row); both are marked used.
  const newsUrls = new Set(forReport.filter((r) => !r.url.endsWith('#nc-research')).map((r) => r.url))
  const listed = forReport.filter((r) => !r.url.endsWith('#nc-research') || !newsUrls.has(r.url.replace(/#nc-research$/, '')))
  const unrouted = await prisma.researchLibraryItem.findMany({
    where: {
      discoveryTopic: 'Sent to news@',
      forReport: false,
      reportUsedAt: null,
      status: { not: 'dismissed' },
      createdAt: { gte: since, lt: end },
    },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select,
  })

  const line = (r: (typeof forReport)[number]) => {
    const why = (r.suggestedAction ?? '').replace(/^Sent to (news|research)@\.\s*/, '')
    return [
      `### ${r.newsTitle || r.title || r.url}`,
      `- Sent: ${r.createdAt.toISOString().slice(0, 10)}`,
      `- Link: ${/^https?:/.test(r.url) ? r.url.replace(/#nc-research$/, '') : 'none (a PDF or note sent to research@; its text is on the row, fetchedContent)'}`,
      r.summary ? `- Summary: ${r.summary}` : null,
      why ? `- Why it was marked: ${why}` : null,
      '',
    ]
      .filter((l) => l !== null)
      .join('\n')
  }

  const md = [
    `# Articles the owner sent for the ${month} edition`,
    '',
    'Read every article below while drafting, but include one only when it earns its place: a compelling, credible figure our',
    'own data lacks, or an anecdote or development that supports or sharpens a finding the edition already makes. Never include',
    'one just because it was sent. Cite what is used (outlet and date); note in the edition log in one line why each other one',
    'was left out. Run with --mark-used once the edition is drafted.',
    '',
    `## Marked for the report (${listed.length})`,
    '',
    listed.length ? listed.map(line).join('\n') : 'None.\n',
    `## Sent to news@ but not routed: read these yourself (${unrouted.length})`,
    '',
    unrouted.length ? unrouted.map(line).join('\n') : 'None.\n',
  ].join('\n')

  const dir = `data/employment-report/${month}`
  mkdirSync(dir, { recursive: true })
  writeFileSync(`${dir}/owner-articles.md`, md)
  console.log(md)
  console.log(`\nWrote ${dir}/owner-articles.md`)

  if (markUsed) {
    const ids = [...forReport, ...unrouted].map((r) => r.id)
    const { count } = await prisma.researchLibraryItem.updateMany({ where: { id: { in: ids } }, data: { reportUsedAt: new Date() } })
    console.log(`Marked ${count} articles as used by the ${month} edition.`)
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
