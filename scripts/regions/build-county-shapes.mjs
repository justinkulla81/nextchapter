// Builds src/lib/regions/data/county-shapes.json: each region's counties as SVG paths for the Talent Hub county map.
// Source: the us-atlas package's counties-10m.json (Census cartographic boundaries, 1:10m) and topojson-client, neither of which the
// app depends on; fetch them once (npm pack us-atlas@3 topojson-client@3, then untar) and pass their paths:
//   node scripts/regions/build-county-shapes.mjs <counties-10m.json> <topojson-client.js>
// Rerun when a region's county list changes (src/lib/regions/regions.ts). The projection is equirectangular with longitude scaled by
// cos(latitude) at the region's middle: close enough for a dozen counties.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const [atlasPath, clientPath] = process.argv.slice(2)
if (!atlasPath || !clientPath) throw new Error('usage: build-county-shapes.mjs <counties-10m.json> <topojson-client.js>')
const topojson = createRequire(import.meta.url)(path.resolve(clientPath))
const atlas = JSON.parse(readFileSync(atlasPath, 'utf8'))
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const regionsSrc = readFileSync(path.join(root, 'src/lib/regions/regions.ts'), 'utf8')
// Each region's slug and its counties' FIPS, read from the config's source (keeps this script free of TypeScript).
const regions = [...regionsSrc.matchAll(/\n {4}slug: '([a-z0-9-]+)',[\s\S]*?counties: \[([\s\S]*?)\]/g)].map((m) => ({ slug: m[1], fips: [...m[2].matchAll(/fips: '(\d{5})'/g)].map((x) => x[1]) }))
const all = topojson.feature(atlas, atlas.objects.counties).features
const W = 600
const out = {}
for (const r of regions) {
  const feats = all.filter((f) => r.fips.includes(String(f.id).padStart(5, '0')))
  const pts = feats.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat(2))
  const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)]
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const s = (W - 20) / ((x1 - x0) * k)
  const H = Math.round((y1 - y0) * s + 20)
  const proj = ([lon, lat]) => [10 + (lon - x0) * k * s, 10 + (y1 - lat) * s]
  const counties = {}
  for (const f of feats) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    let d = '', sx = 0, sy = 0, n = 0
    for (const poly of polys) for (const ring of poly) {
      d += ring.map((p, i) => { const [x, y] = proj(p); sx += x; sy += y; n++; return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}` }).join('') + 'Z'
    }
    counties[String(f.id).padStart(5, '0')] = { d, cx: +(sx / n).toFixed(1), cy: +(sy / n).toFixed(1) }
  }
  out[r.slug] = { width: W, height: H, counties }
}
writeFileSync(path.join(root, 'src/lib/regions/data/county-shapes.json'), JSON.stringify(out) + '\n')
console.log(Object.entries(out).map(([k, v]) => `${k}: ${Object.keys(v.counties).length} counties`).join('\n'))
