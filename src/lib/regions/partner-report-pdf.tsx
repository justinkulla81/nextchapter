import 'server-only'
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import type { PartnerReport, ReportFigure, ReportTable } from './partner-report'

// The partner's monthly jobs report as a PDF (@react-pdf/renderer, as the year's report in src/lib/workforce/annual-report-pdf.tsx).
// Standard Helvetica only. The partner's logo is fetched once at download (PNG or JPEG, five seconds at most); without it the cover
// carries the name alone, so a moved or broken logo never breaks the file.

const INK = '#1f2933'
const MUTED = '#5b6672'
const RULE = '#d9dee3'
const ACCENT = '#1f4e79'

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 56, paddingHorizontal: 44, fontFamily: 'Helvetica', fontSize: 9.5, color: INK },
  cover: { paddingTop: 150, paddingHorizontal: 56, fontFamily: 'Helvetica', color: INK },
  logo: { maxHeight: 64, maxWidth: 220, objectFit: 'contain', marginBottom: 28 },
  coverOrg: { fontSize: 14, color: MUTED, marginBottom: 8 },
  coverTitle: { fontSize: 28, fontFamily: 'Helvetica-Bold', color: ACCENT, marginBottom: 12 },
  coverEdition: { fontSize: 14, marginBottom: 28 },
  coverNote: { fontSize: 10, color: MUTED, marginTop: 6, lineHeight: 1.4 },
  h2: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: ACCENT, marginBottom: 6 },
  lead: { fontSize: 11, marginBottom: 10, lineHeight: 1.35 },
  section: { marginBottom: 18 },
  row: { borderBottomWidth: 1, borderBottomColor: RULE, paddingVertical: 4 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontFamily: 'Helvetica-Bold', maxWidth: '75%' },
  value: { fontFamily: 'Helvetica-Bold' },
  source: { fontSize: 7.5, color: MUTED, marginTop: 2, lineHeight: 1.3 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: RULE, paddingVertical: 3 },
  th: { fontFamily: 'Helvetica-Bold', fontSize: 8.5 },
  td: { fontSize: 8.5 },
  note: { fontSize: 8.5, color: MUTED, marginTop: 4, lineHeight: 1.35 },
  footer: { position: 'absolute', bottom: 26, left: 44, right: 44, fontSize: 7.5, color: MUTED, flexDirection: 'row', justifyContent: 'space-between' },
})

function Figures({ title, figures, lead }: { title: string; figures: ReportFigure[]; lead?: string }) {
  return (
    <View style={s.section}>
      <Text style={s.h2}>{title}</Text>
      {lead && <Text style={s.lead}>{lead}</Text>}
      {figures.map((f) => (
        <View key={f.label} style={s.row} wrap={false}>
          <View style={s.rowTop}>
            <Text style={s.label}>{f.label}</Text>
            <Text style={s.value}>{f.value}</Text>
          </View>
          <Text style={s.source}>Source: {f.source}</Text>
        </View>
      ))}
    </View>
  )
}

function Table({ t }: { t: ReportTable }) {
  const first = t.head.length > 4 ? '28%' : '46%'
  const rest = `${(100 - Number(first.replace('%', ''))) / Math.max(1, t.head.length - 1)}%`
  const w = (i: number) => ({ width: i === 0 ? first : rest, paddingRight: 4 })
  return (
    <View style={s.section}>
      <Text style={s.h2}>{t.title}</Text>
      <View style={s.tr}>{t.head.map((h, i) => <Text key={h} style={[s.th, w(i)]}>{h}</Text>)}</View>
      {t.rows.map((r) => (
        <View key={r.join('|')} style={s.tr} wrap={false}>{r.map((c, i) => <Text key={`${i}-${c}`} style={[s.td, w(i)]}>{c}</Text>)}</View>
      ))}
      {t.note && <Text style={s.note}>{t.note}</Text>}
      <Text style={s.source}>Source: {t.source}</Text>
    </View>
  )
}

export function PartnerReportDocument({ r, logo }: { r: PartnerReport; logo: Buffer | null }) {
  return (
    <Document title={`${r.orgName}: ${r.title}, ${r.edition}`} author={r.orgName} creator="NextChapter">
      <Page size="LETTER" style={s.cover}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt; the name is printed below it. */}
        {logo && <Image src={logo} style={s.logo} />}
        <Text style={s.coverOrg}>{r.orgName}</Text>
        <Text style={s.coverTitle}>{r.title}</Text>
        <Text style={s.coverEdition}>{r.edition}</Text>
        <Text style={s.coverNote}>{r.countiesLine}</Text>
        <Text style={s.coverNote}>Every figure carries its source and the date it was read.</Text>
        <Text style={s.coverNote}>{r.builtLabel}</Text>
      </Page>
      <Page size="LETTER" style={s.page}>
        <Figures title="This month at a glance" figures={r.headline} lead={r.headlineLine} />
        {r.tables.filter((t) => !t.title.startsWith('Largest layoff') && !t.title.includes('against')).map((t) => <Table key={t.title} t={t} />)}
        <Figures title="Layoffs in the region" figures={r.layoffs} />
        {r.tables.filter((t) => t.title.startsWith('Largest layoff') || t.title.includes('against')).map((t) => <Table key={t.title} t={t} />)}
        <View style={s.section}>
          <Text style={s.h2}>What the figures cover</Text>
          <Text style={s.note}>{r.scopeNote}</Text>
        </View>
        <View style={s.footer} fixed>
          <Text>{r.orgName} · {r.title} · {r.edition}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

/** The logo as bytes, or null: PNG or JPEG only (the renderer reads no other), 1 MB at most, five seconds at most. */
async function logoBytes(url: string | null): Promise<Buffer | null> {
  if (!url) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' })
    const type = res.headers.get('content-type') ?? ''
    if (!res.ok || !/image\/(png|jpe?g)/.test(type)) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length <= 1_000_000 ? buf : null
  } catch {
    return null
  }
}

export async function renderPartnerReportPdf(r: PartnerReport): Promise<Buffer> {
  return renderToBuffer(<PartnerReportDocument r={r} logo={await logoBytes(r.logoUrl)} />)
}
