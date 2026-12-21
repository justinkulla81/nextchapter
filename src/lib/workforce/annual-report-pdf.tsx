import 'server-only'
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import type { AnnualReport, AnnualSection } from './annual-report'

// The year's report as a PDF (@react-pdf/renderer, the same renderer as the résumé and LinkedIn exports). Standard Helvetica only,
// so nothing is fetched or bundled at render time. A cover page, then one block per section: the move levels side by side, every
// other figure as a row with its source line under it.

const INK = '#1f2933'
const MUTED = '#5b6672'
const RULE = '#d9dee3'
const ACCENT = '#1f4e79'

const s = StyleSheet.create({
  page: { paddingTop: 48, paddingBottom: 56, paddingHorizontal: 48, fontFamily: 'Helvetica', fontSize: 10, color: INK },
  cover: { paddingTop: 200, paddingHorizontal: 56, fontFamily: 'Helvetica', color: INK },
  coverOrg: { fontSize: 14, color: MUTED, marginBottom: 8 },
  coverTitle: { fontSize: 28, fontFamily: 'Helvetica-Bold', color: ACCENT, marginBottom: 16 },
  coverPeriod: { fontSize: 13, marginBottom: 32 },
  coverNote: { fontSize: 10, color: MUTED, marginTop: 8, lineHeight: 1.4 },
  h2: { fontSize: 14, fontFamily: 'Helvetica-Bold', color: ACCENT, marginBottom: 8 },
  section: { marginBottom: 20 },
  levels: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  level: { width: '33.33%', paddingRight: 8, paddingBottom: 8 },
  levelBox: { borderWidth: 1, borderColor: RULE, borderRadius: 3, padding: 8, minHeight: 58 },
  levelValue: { fontSize: 16, fontFamily: 'Helvetica-Bold' },
  levelLabel: { fontSize: 9, marginTop: 3 },
  row: { borderBottomWidth: 1, borderBottomColor: RULE, paddingVertical: 5 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontFamily: 'Helvetica-Bold', fontSize: 10, maxWidth: '75%' },
  value: { fontFamily: 'Helvetica-Bold', fontSize: 10 },
  source: { fontSize: 8, color: MUTED, marginTop: 2 },
  note: { fontSize: 9, color: MUTED, marginTop: 4, lineHeight: 1.3 },
  footer: { position: 'absolute', bottom: 28, left: 48, right: 48, fontSize: 8, color: MUTED, flexDirection: 'row', justifyContent: 'space-between' },
})

function Levels({ sec }: { sec: AnnualSection }) {
  return (
    <View style={s.section} wrap={false}>
      <Text style={s.h2}>{sec.title}</Text>
      <View style={s.levels}>
        {sec.figures.map((f) => (
          <View key={f.label} style={s.level}>
            <View style={s.levelBox}>
              <Text style={s.levelValue}>{f.value}</Text>
              <Text style={s.levelLabel}>{f.label}</Text>
            </View>
          </View>
        ))}
      </View>
      {sec.note && <Text style={s.note}>{sec.note}</Text>}
      {sec.figures.map((f) => (
        <Text key={`src-${f.label}`} style={s.source}>{f.label}: {f.source}</Text>
      ))}
    </View>
  )
}

function Rows({ sec }: { sec: AnnualSection }) {
  return (
    <View style={s.section}>
      <Text style={s.h2}>{sec.title}</Text>
      {sec.figures.map((f) => (
        <View key={f.label} style={s.row} wrap={false}>
          <View style={s.rowTop}>
            <Text style={s.label}>{f.label}</Text>
            <Text style={s.value}>{f.value}</Text>
          </View>
          <Text style={s.source}>{f.source}</Text>
        </View>
      ))}
      {sec.note && <Text style={s.note}>{sec.note}</Text>}
    </View>
  )
}

export function AnnualReportDocument({ r }: { r: AnnualReport }) {
  return (
    <Document title={`${r.orgName}: ${r.title}`} author={r.orgName} creator="NextChapter">
      <Page size="LETTER" style={s.cover}>
        <Text style={s.coverOrg}>{r.orgName}</Text>
        <Text style={s.coverTitle}>{r.title}</Text>
        <Text style={s.coverPeriod}>{r.periodLabel}</Text>
        <Text style={s.coverNote}>{r.privacyNote}</Text>
        <Text style={s.coverNote}>Every figure carries its source and the date it was read.</Text>
        <Text style={s.coverNote}>{r.builtLabel}</Text>
      </Page>
      <Page size="LETTER" style={s.page}>
        {r.sections.map((sec) => (sec.key === 'moves' ? <Levels key={sec.key} sec={sec} /> : <Rows key={sec.key} sec={sec} />))}
        <View style={s.footer} fixed>
          <Text>{r.orgName} · {r.title}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

export async function renderAnnualReportPdf(r: AnnualReport): Promise<Buffer> {
  return renderToBuffer(<AnnualReportDocument r={r} />)
}
