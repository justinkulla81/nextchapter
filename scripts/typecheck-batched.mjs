// Type-checks the project with the repo's own TypeScript (the same compiler, config and diagnostics as `tsc --noEmit -p .`),
// in a fraction of tsc's memory, so CI fits a 7 GB GitHub runner (the repo going private, 2026-12-21).
//
// Why: one `tsc` process peaks above 7 GB here. About 1.8 GB of that is the parsed Prisma client (`.prisma/client/index.d.ts`,
// ~79 MB for 617 models); most of the rest is the type checker's caches, which grow with every file checked and are only
// freed with the checker. Splitting the project into tsconfig slices does not help much: each slice's import closure is
// 30-40 MB of the 52 MB of source, so every slice re-parses most of the code and the Prisma client.
//
// How: the source files are parsed and bound once and shared, the way the language service shares them between programs.
// The root files are checked in batches; each batch gets a fresh program (structure reused from the last one, so nothing is
// re-parsed or re-resolved) and so a fresh type checker, and the previous checker's caches are freed. Every file is still
// checked by a full checker over the whole program, so the errors are the ones tsc reports.
//
// Usage: node scripts/typecheck-batched.mjs [--batches N] [-p tsconfig.json]   (exit 0 clean, 2 on errors, like tsc)
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const args = process.argv.slice(2)
const argValue = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const batches = Math.max(1, Number(argValue('--batches', process.env.TYPECHECK_BATCHES ?? '4')) || 4)
const configPath = path.resolve(argValue('-p', 'tsconfig.json'))
const verbose = args.includes('--verbose')

const reportHost = {
  getCanonicalFileName: (f) => f,
  getCurrentDirectory: ts.sys.getCurrentDirectory,
  getNewLine: () => ts.sys.newLine,
}
const pretty = process.stdout.isTTY && !args.includes('--pretty=false')
const format = (diags) =>
  pretty ? ts.formatDiagnosticsWithColorAndContext(diags, reportHost) : ts.formatDiagnostics(diags, reportHost)

const configDiagnostics = []
const parsed = ts.getParsedCommandLineOfConfigFile(configPath, { noEmit: true }, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (d) => configDiagnostics.push(d),
})
if (!parsed) {
  process.stdout.write(format(configDiagnostics))
  process.exit(2)
}
// Same as `tsc --noEmit`; incremental build info is not written by this checker.
const options = { ...parsed.options, noEmit: true, incremental: false, tsBuildInfoFile: undefined }

// One parsed SourceFile per path, shared by every program below (the binder skips a file that is already bound).
const baseHost = ts.createCompilerHost(options)
const sourceFiles = new Map()
const host = {
  ...baseHost,
  getSourceFile(fileName, languageVersion, onError, shouldCreate) {
    const key = path.resolve(fileName)
    let sf = sourceFiles.get(key)
    if (!sf || shouldCreate) {
      sf = baseHost.getSourceFile(fileName, languageVersion, onError, shouldCreate)
      if (sf) sourceFiles.set(key, sf)
    }
    return sf
  },
}

const started = Date.now()
const mb = () => Math.round(process.memoryUsage().rss / 1048576)
const log = (msg) => verbose && process.stderr.write(`[typecheck] ${msg}\n`)

let program = ts.createProgram({ rootNames: parsed.fileNames, options, host, configFileParsingDiagnostics: parsed.errors })
const all = [...ts.getConfigFileParsingDiagnostics(parsed), ...program.getConfigFileParsingDiagnostics()]
const seen = new Set()
const add = (diags) => {
  for (const d of diags) {
    // A diagnostic can come back from more than one checker (global ones); report it once.
    const key = `${d.file?.fileName ?? ''}:${d.start ?? ''}:${d.code}:${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`
    if (seen.has(key)) continue
    seen.add(key)
    all.push(d)
  }
}
add(program.getOptionsDiagnostics())
add(program.getSyntacticDiagnostics())
log(`parsed ${program.getSourceFiles().length} files, rss ${mb()} MB, ${((Date.now() - started) / 1000).toFixed(0)} s`)

if (all.length === 0) {
  add(program.getGlobalDiagnostics())
  // Every file in the program (project files, their imports and declaration files), in a stable order, checked once.
  const files = program.getSourceFiles().map((sf) => sf.fileName)
  const size = Math.ceil(files.length / batches)
  for (let b = 0; b < batches; b++) {
    const chunk = files.slice(b * size, (b + 1) * size)
    if (chunk.length === 0) continue
    if (b > 0) program = ts.createProgram({ rootNames: parsed.fileNames, options, host, oldProgram: program, configFileParsingDiagnostics: parsed.errors })
    for (const fileName of chunk) add(program.getSemanticDiagnostics(program.getSourceFile(fileName)))
    add(program.getGlobalDiagnostics())
    log(`batch ${b + 1}/${batches}: ${chunk.length} files, rss ${mb()} MB, ${((Date.now() - started) / 1000).toFixed(0)} s`)
  }
}

const sorted = ts.sortAndDeduplicateDiagnostics(all)
if (sorted.length) process.stdout.write(format(sorted))
const errors = sorted.filter((d) => d.category === ts.DiagnosticCategory.Error).length
if (errors) process.stdout.write(`${ts.sys.newLine}Found ${errors} error${errors === 1 ? '' : 's'}.${ts.sys.newLine}`)
log(`done in ${((Date.now() - started) / 1000).toFixed(0)} s, ${errors} errors`)
process.exit(errors ? 2 : 0)
